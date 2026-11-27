// Fast drop-in for makefun-diff 1.0.0 (MIT, derived from jsdiff 9.0.0).
// run(input) returns, for every input { old, new }, exactly the patch string
// makefun-diff 1.0.0's diffPatch returns: lines cut after every '\n' (a '\r'
// is part of its line, a last line with no '\n' is a line too); the common
// prefix of lines is kept, then the common suffix of the lines left; between
// them Myers's greedy search from the first lines, keeping on each diagonal
// the path reaching furthest into the old text, the deletion winning ties,
// never moving past either text's end, pruning no edge diagonal, and
// following every run of lines equal in both as far as it goes; the first
// path to reach both ends is the script. The patch is the header line
// makefun-diff/1 old=N new=M hunks=H deleted=D inserted=I, then each hunk's
// '@ os ol ns nl' line and one '=/-/+' line per line it covers, deletions
// before insertions in each change run, up to 3 kept lines before and after
// each run, runs at most 6 kept lines apart sharing a hunk, a line with no
// trailing newline written with one and followed by a '%' line, and identical
// texts answered by the first line alone.
//
// How this module is faster than the reference while returning the same
// answer on every input:
//   - Lines are interned once per case into small integers (one shared Map
//     for both texts), so every line comparison in the search is one integer
//     comparison instead of a string comparison.
//   - The search keeps Myers's V arrays (one Int32Array row per edit depth)
//     instead of the reference's per-diagonal path objects with linked-list
//     histories, and the edit script is recovered by backtracking the V
//     history. The forward step applies the reference's rule exactly:
//     deletion preferred on ties, moves past either text's end refused.
//   - The two edge diagonals of each depth are handled apart, so the inner
//     loop carries no diagonal-bound guards.
//   - The snake follows equal lines with no bounds checks: a sentinel id
//     (-1 on the old side, -2 on the new side, both unlike every real id
//     and unlike each other) is written at the end of the searched region,
//     so a snake stops by mismatch alone.
//   - The patch is rendered by pushing the op and the line as separate
//     array entries and joining once, instead of concatenating a string per
//     patched line.
// Nothing is cached from one case to the next: every run() call builds its
// own interning map and its own V history, then drops them.

/** The kept lines a hunk shows before and after each change run. */
const CONTEXT = 3;

/** One line of the patch, pushed as separate entries (op, line, maybe tail). */
function pushWritten(out, kind, line) {
  const op = kind === 0 ? '=' : kind === 1 ? '-' : '+';
  if (line.endsWith('\n')) {
    out.push(op, line);
  } else {
    out.push(op, line, '\n%\n');
  }
}

/** Render the patch from merged runs over the full token string arrays. */
function renderPatch(a, b, runs) {
  const n = a.length;
  const m = b.length;
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === 0) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes.length > 0 ? changes[changes.length - 1] : undefined;
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === 1) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }
  const hunks = [];
  for (const c of changes) {
    const h = hunks.length > 0 ? hunks[hunks.length - 1] : undefined;
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) pushWritten(out, 0, a[at]);
      for (let i = 0; i < c.dels; i++) pushWritten(out, 1, a[c.o + i]);
      for (let i = 0; i < c.ins; i++) pushWritten(out, 2, b[c.p + i]);
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) pushWritten(out, 0, a[at]);
  }
  return out.join('');
}

// ------------------------------------------------------------------ interning
// A text's lines as integer ids plus the line strings for the patch. Lines
// are the text cut after every '\n'; a last line with no '\n' is a line too.
// Two lines are equal exactly when they are the same code units, newline or
// its absence included, so a line's id is its part's id doubled, plus one
// when the line has no trailing newline. The id arrays carry one spare slot
// past the last line, where the search writes its snake sentinel.

/** Intern both texts' lines into one id space; returns { ids, strs } each. */
function internLines(oldText, newText) {
  const map = new Map();
  let next = 0;
  const internPart = (part) => {
    let id = map.get(part);
    if (id === undefined) {
      id = next++;
      map.set(part, id);
    }
    return id;
  };
  const build = (text) => {
    const parts = text.split('\n');
    const last = parts.length - 1;
    const count = parts.length - (parts[last] === '' ? 1 : 0);
    const ids = new Int32Array(count + 1);
    const strs = new Array(count);
    for (let i = 0; i < last; i++) {
      ids[i] = internPart(parts[i]) * 2;
      strs[i] = parts[i] + '\n';
    }
    if (parts[last] !== '') {
      ids[last] = internPart(parts[last]) * 2 + 1;
      strs[last] = parts[last];
    }
    return { ids, strs };
  };
  return { A: build(oldText), B: build(newText) };
}

// --------------------------------------------------------------------- Myers
// The greedy search over the middle slices a[offA, offA+n) and b[offB, offB+m),
// in integer ids. V rows are kept (row d is an Int32Array of length 2d+1,
// diagonal k at index k+d, holding the furthest old-lines-consumed count x
// reached on k after d edits, or -1 for a diagonal no path reached). The
// backtrack replays the same choice the forward step made at each depth, so
// it recovers the reference's first path to both ends, ties included.

/** One snake: from (xx, xx-k), follow equal lines as far as they go. */
function stepSnake(a, b, offA, offB, xx, k) {
  let yy = xx - k;
  while (a[offA + xx] === b[offB + yy]) {
    xx++;
    yy++;
  }
  return xx;
}

/** The forward greedy search; returns { D, rows }. */
function search(a, b, offA, offB, n, m) {
  // Sentinels at the searched region's ends: unlike every real id (>= 0) and
  // unlike each other, so every snake stops by mismatch alone.
  a[offA + n] = -1;
  b[offB + m] = -2;
  const rows = [];
  let x = 0;
  let y = 0;
  while (a[offA + x] === b[offB + y]) {
    x++;
    y++;
  }
  let row = new Int32Array(1);
  row[0] = x;
  rows.push(row);
  if (x === n && y === m) return { D: 0, rows };
  const maxEdit = n + m;
  for (let d = 1; d <= maxEdit; d++) {
    row = new Int32Array(2 * d + 1);
    const prev = rows[d - 1];
    let doneK = 0;
    let done = false;
    // Diagonal k = -d: only an insertion can reach it, from prev[0].
    {
      const v = prev[0];
      const xIns = v >= 0 && v + d - 1 < m ? v : -1;
      if (xIns >= 0) {
        const xx = stepSnake(a, b, offA, offB, xIns, -d);
        row[0] = xx;
        if (xx === n && xx + d === m) {
          doneK = -d;
          done = true;
        }
      } else {
        row[0] = -1;
      }
    }
    if (!done) {
      for (let k = -d + 2, ki = 2; k <= d - 2; k += 2, ki += 2) {
        const vDel = prev[ki - 2];
        const vIns = prev[ki];
        // A deletion needs an old line left; an insertion needs a new one.
        const xDel = vDel >= 0 && vDel < n ? vDel + 1 : -1;
        const xIns = vIns >= 0 && vIns - (k + 1) < m ? vIns : -1;
        if (xDel < 0 && xIns < 0) {
          row[ki] = -1;
          continue;
        }
        // The deletion wins ties, as the reference's rule says.
        const xx = stepSnake(a, b, offA, offB, xDel >= xIns ? xDel : xIns, k);
        row[ki] = xx;
        if (xx === n && xx - k === m) {
          doneK = k;
          done = true;
          break;
        }
      }
    }
    if (!done) {
      // Diagonal k = d: only a deletion can reach it, from prev[2d-2].
      const v = prev[2 * d - 2];
      const xDel = v >= 0 && v < n ? v + 1 : -1;
      if (xDel >= 0) {
        const xx = stepSnake(a, b, offA, offB, xDel, d);
        row[2 * d] = xx;
        if (xx === n && xx - d === m) {
          doneK = d;
          done = true;
        }
      } else {
        row[2 * d] = -1;
      }
    }
    rows.push(row);
    if (done) return { D: d, rows, kEnd: doneK };
  }
  throw new Error('makefun-diff: the search ended without reaching both ends');
}

/** Backtrack the V history into a reversed per-line ops list (0/1/2). */
function backtrack(rows, n, m, D) {
  const ops = [];
  let x = n;
  let y = m;
  for (let d = D; d >= 1; d--) {
    const k = x - y;
    const ki = k + d;
    const prev = rows[d - 1];
    const vDel = k > -d ? prev[ki - 2] : -1;
    const vIns = k < d ? prev[ki] : -1;
    const xDel = vDel >= 0 && vDel < n ? vDel + 1 : -1;
    const xIns = vIns >= 0 && vIns - (k + 1) < m ? vIns : -1;
    const del = xDel >= xIns;
    const x0 = del ? xDel : xIns;
    while (x > x0) {
      ops.push(0);
      x--;
      y--;
    }
    if (del) {
      ops.push(1);
      x--;
    } else {
      ops.push(2);
      y--;
    }
  }
  while (x > 0) {
    ops.push(0);
    x--;
    y--;
  }
  return ops;
}

/** Merge a reversed per-line ops list into runs in forward order. */
function opsToRuns(ops, prefix, suffix) {
  const runs = [];
  if (prefix > 0) runs.push({ kind: 0, count: prefix });
  for (let i = ops.length - 1; i >= 0; i--) {
    const kind = ops[i];
    const last = runs.length > 0 ? runs[runs.length - 1] : undefined;
    if (last !== undefined && last.kind === kind) last.count++;
    else runs.push({ kind, count: 1 });
  }
  if (suffix > 0) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === 0) last.count += suffix;
    else runs.push({ kind: 0, count: suffix });
  }
  return runs;
}

// ---------------------------------------------------------------------- entry
/** The merged edit-script runs of the two texts' line-id arrays. */
function diffRuns(a, b, N, M) {
  let prefix = 0;
  while (prefix < N && prefix < M && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < N - prefix && suffix < M - prefix && a[N - 1 - suffix] === b[M - 1 - suffix]) suffix++;
  const n = N - prefix - suffix;
  const m = M - prefix - suffix;
  if (n === 0 && m === 0) return [{ kind: 0, count: N }];
  const found = search(a, b, prefix, prefix, n, m);
  const ops = backtrack(found.rows, n, m, found.D);
  return opsToRuns(ops, prefix, suffix);
}

/** makefun-diff 1.0.0's answer for one case's input, faster. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const { A, B } = internLines(input.old, input.new);
  const runs = diffRuns(A.ids, B.ids, A.strs.length, B.strs.length);
  return renderPatch(A.strs, B.strs, runs);
}
