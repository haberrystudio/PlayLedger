import { unstable_rethrow } from "next/navigation";

/** What a server action sends back when it did not work. */
export type Failed = { __failed: string };

/**
 * The live site hides the text of errors thrown on the server, so the cashier would only see a general
 * message. This sends the reason ("Only 2 left", "Station is busy") back as an answer instead.
 */
export function reply<A extends unknown[], T>(work: (...args: A) => Promise<T>) {
  return async (...args: A): Promise<T | Failed> => {
    try {
      return await work(...args);
    } catch (err) {
      unstable_rethrow(err); // redirects are not failures
      const name = err instanceof Error ? err.name : "";
      if (name === "TimeoutError" || err instanceof TypeError) return { __failed: "No connection to the server. Check the internet and try again." };
      return { __failed: err instanceof Error && err.message ? err.message : "That did not work. Please try again." };
    }
  };
}
