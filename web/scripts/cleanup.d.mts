import type { ChildProcess } from "node:child_process";
export function ended(child: ChildProcess, ms?: number): Promise<boolean>;
export function removed(folder: string, remove?: (folder: string, options: object) => void): boolean;
