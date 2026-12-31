/** Splits a typed argument line at spaces; quote marks are not interpreted. */
export const splitWords = (line: string): string[] => (line.trim() === '' ? [] : line.trim().split(/\s+/));
