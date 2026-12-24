/** An error whose message is safe and useful to show the person who uploaded the file. */
export class UserError extends Error {
  constructor(
    message: string,
    readonly statusCode = 422,
  ) {
    super(message);
    this.name = 'UserError';
  }
}

export const GENERIC_FAILURE =
  'The conversion failed. The file may be damaged, password protected, or use features the target format cannot hold.';
