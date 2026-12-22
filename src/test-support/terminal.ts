import { PassThrough } from "node:stream";
import type { ReadStream, WriteStream } from "node:tty";

export function terminalStreams() {
	const input = new PassThrough() as PassThrough & ReadStream;
	const output = new PassThrough() as PassThrough & WriteStream;
	Object.defineProperty(input, "isTTY", { value: true, configurable: true });
	Object.defineProperty(output, "isTTY", { value: true });
	input.setRawMode = () => input;
	let text = "";
	output.on("data", (chunk) => {
		text += chunk.toString();
	});
	return { input, output, text: () => text };
}
