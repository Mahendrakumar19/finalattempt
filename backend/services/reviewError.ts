/** A refusal the admin can act on; the message is shown as it is. */
export class ReviewError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
