import "dotenv/config"
import { readFileSync } from "node:fs";


const data = JSON.parse(readFileSync("data/dataset.json", "utf-8"));
const dev = data.filter((r: any) => r.split === "dev").length;

console.log(`Datensatz: ${data.length} Nachrichten, ${dev} dev, ${data.length - dev} test`);
console.log(`OpenRouter-Schlüssel: ${process.env.OPENROUTER_API_KEY ? "gefunden" : "FEHLT"}`);
