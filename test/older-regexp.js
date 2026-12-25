/** The patterns of Safari before 16.4, which stops at every one that looks behind. */
export class OlderRegExp extends RegExp {
  constructor(source, flags) {
    if (/\(\?<[=!]/.test(source)) throw new SyntaxError('Invalid regular expression: invalid group specifier name');
    super(source, flags);
  }
}
