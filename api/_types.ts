// The parts of Vercel's request and response helpers that the functions use.
// Declared here instead of depending on @vercel/node, which is Vercel's whole
// build toolchain. (Files starting with _ don't become functions.)
import type { IncomingMessage, ServerResponse } from 'node:http'

export interface VercelRequest extends IncomingMessage {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any
}

export interface VercelResponse extends ServerResponse {
  status(code: number): VercelResponse
  json(body: unknown): VercelResponse
}
