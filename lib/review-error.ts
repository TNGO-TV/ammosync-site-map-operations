export class ReviewHttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ReviewHttpError";
    this.status = status;
    this.code = code;
  }
}
