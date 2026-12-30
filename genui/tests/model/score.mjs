import { readFileSync } from "node:fs";
import { worksheet, score } from "./scoring.mjs";

try {
	const command = process.argv[2];
	if (command !== "init" && command !== "score") throw new Error();
	console.log(JSON.stringify(command === "init" ? worksheet() : score(JSON.parse(readFileSync(0, "utf8"))), null, 2));
} catch {
	console.error("Invalid input. Use: node tests/model/score.mjs init | node tests/model/score.mjs score");
	process.exitCode = 1;
}
