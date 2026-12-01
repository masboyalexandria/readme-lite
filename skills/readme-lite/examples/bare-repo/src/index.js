import { greet } from "./util.js";

export function main() {
  const port = process.env.PORT || 3000;
  console.log(greet("world"), "on port", port);
}

main();
