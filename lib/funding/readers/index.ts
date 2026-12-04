import { euFunding } from "./eu-funding";
import { simplerGrants } from "./simpler-grants";
import type { Reader } from "./types";

/** Every open-data reader, in the order the nightly job runs them. */
export const READERS: Reader[] = [simplerGrants, euFunding];
