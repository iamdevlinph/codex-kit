import {
	lstatSync,
	mkdirSync,
	readFileSync,
	readlinkSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname } from "node:path";

type Undo = () => void;
let changes: Array<[string, Undo]> | undefined;

// One synchronous install can replace settings, hooks and assets before the
// final state write. Only undo files actually changed by that install.
export function withFileRollback(apply: () => void): void {
	const previous = changes;
	changes = [];
	try {
		apply();
	} catch (error) {
		for (const [file, restore] of changes.reverse()) {
			try {
				restore();
			} catch (failure) {
				console.warn(`Could not restore ${file}: ${String(failure)}`);
			}
		}
		throw error;
	} finally {
		changes = previous;
	}
}

function snapshot(file: string): Undo {
	const stat = lstatSync(file, { throwIfNoEntry: false });
	if (!stat) return () => rmSync(file, { force: true });
	if (!stat.isFile() && !stat.isSymbolicLink())
		throw new Error(`Expected a file at ${file}.`);
	const original = stat.isSymbolicLink()
		? readlinkSync(file)
		: readFileSync(file);
	return () => {
		mkdirSync(dirname(file), { recursive: true });
		const temporary = `${file}.restore-${process.pid}`;
		if (typeof original === "string") symlinkSync(original, temporary);
		else writeFileSync(temporary, original, { flag: "wx", mode: stat.mode });
		renameSync(temporary, file);
	};
}

export function changeFile(file: string, change: () => void): void {
	const undo = changes && snapshot(file);
	change();
	if (undo) changes?.push([file, undo]);
}

// Never discard a moved custom agent if its original location cannot be
// restored. A failed reverse rename leaves the on-disk copy recoverable.
export function recordMove(source: string, target: string): void {
	changes?.push([
		source,
		() => {
			mkdirSync(dirname(source), { recursive: true, mode: 0o700 });
			if (lstatSync(source, { throwIfNoEntry: false }))
				throw new Error(`Kept existing file and backup at ${target}.`);
			renameSync(target, source);
		},
	]);
}
