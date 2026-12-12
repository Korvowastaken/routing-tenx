import { fileURLToPath } from "node:url";

const dist = new URL(".", import.meta.resolve("@earendil-works/pi-coding-agent"));
const { AuthStorage } = await import(new URL("core/auth-storage.js", dist));
// Exercise Pi's CLI without reading or creating any credentials file.
AuthStorage.create = () => AuthStorage.inMemory();
process.argv.splice(2, 0, "--extension", fileURLToPath(new URL("./floor-provider.mjs", import.meta.url)));
await import(new URL("cli.js", dist));
