// An error that carries an HTTP status code.
// Routes and services throw it (e.g. throw new HttpError(409, 'Username is taken'));
// the error handler in app.js turns it into a JSON response.
export class HttpError extends Error {
  // field (optional): which form input the error is about, so the client can show it there.
  constructor(status, message, field) {
    super(message);
    this.status = status;
    this.field = field;
    this.expose = true; // safe to show this message to the client
  }
}
