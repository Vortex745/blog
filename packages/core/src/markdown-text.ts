function isWhitespaceChar(code: number): boolean {
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d;
}

function isAsciiDigit(code: number): boolean {
  return code >= 0x30 && code <= 0x39;
}

export function isBackslashEscaped(text: string, index: number): boolean {
  let backslashes = 0;
  for (let cursor = index - 1; cursor >= 0 && text.charCodeAt(cursor) === 0x5c; cursor -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

/**
 * Matches a single-dollar inline LaTeX span starting at `start` (`$`).
 * Follows Pandoc bounds (no space after opening `$` or before closing `$`,
 * no ASCII digit after closing `$`) so CJK-adjacent math matches while
 * currency prose like `$50 and $100` is left untouched.
 */
export function findInlineMathClose(src: string, start: number, max: number): number {
  if (start + 2 >= max) return -1;
  if (src.charCodeAt(start) !== 0x24 || src.charCodeAt(start + 1) === 0x24) return -1;
  if (start > 0 && isAsciiDigit(src.charCodeAt(start - 1))) return -1;
  if (isWhitespaceChar(src.charCodeAt(start + 1))) return -1;

  for (let cursor = start + 1; cursor < max; cursor += 1) {
    const code = src.charCodeAt(cursor);
    if (code === 0x5c) {
      cursor += 1;
      continue;
    }
    if (code === 0x60) {
      return -1;
    }
    if (code === 0x24) {
      if (cursor === start + 1) return -1;
      if (isWhitespaceChar(src.charCodeAt(cursor - 1))) return -1;
      if (cursor + 1 < max) {
        const after = src.charCodeAt(cursor + 1);
        if (isAsciiDigit(after) || after === 0x24) return -1;
      }
      return cursor;
    }
  }
  return -1;
}

export function findDoubleDollarClose(src: string, start: number, max: number): number {
  for (let cursor = start; cursor + 1 < max; cursor += 1) {
    const code = src.charCodeAt(cursor);
    if (code === 0x5c) {
      cursor += 1;
      continue;
    }
    if (code === 0x24 && src.charCodeAt(cursor + 1) === 0x24) {
      return cursor;
    }
  }
  return -1;
}

function unwrapMathForPlainText(value: string): string {
  const withoutDisplay = value.replace(/\$\$([\s\S]+?)\$\$/g, (_match, expr: string) =>
    expr.trim(),
  );
  let result = "";
  let index = 0;
  while (index < withoutDisplay.length) {
    if (
      withoutDisplay.charCodeAt(index) === 0x5c &&
      withoutDisplay.charCodeAt(index + 1) === 0x24
    ) {
      result += "$";
      index += 2;
      continue;
    }
    if (withoutDisplay.charCodeAt(index) === 0x24) {
      const close = findInlineMathClose(withoutDisplay, index, withoutDisplay.length);
      if (close !== -1) {
        result += withoutDisplay.slice(index + 1, close);
        index = close + 1;
        continue;
      }
    }
    result += withoutDisplay[index];
    index += 1;
  }
  return result;
}

export function stripMarkdown(value: string, { preserveWordPunctuation = false } = {}): string {
  return unwrapMathForPlainText(value)
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(
      preserveWordPunctuation ? /((?<=[a-z0-9])[-_]+(?=[a-z0-9]))|[`*_>#-]/gi : /[`*_>#-]/g,
      preserveWordPunctuation ? "$1" : "",
    )
    .replace(/\s+/g, " ")
    .trim();
}
