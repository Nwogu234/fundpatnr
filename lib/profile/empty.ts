import type { CompanyProfile } from "../types";

export function emptyProfile(): CompanyProfile {
  return {
    website: "",
    linkedin: "",
    pastedAbout: "",
    name: "",
    oneLiner: "",
    customer: "",
    problem: "",
    description: "",
    traction: "",
    team: "",
    sector: "",
    logoUrl: "",
    colors: [],
    stageGuess: "",
    location: "",
    company: { status: "", number: "", legalName: "", incorporatedOn: "", active: null, address: "", officers: [], sicCodes: [] },
    sources: {},
    notes: [],
    foundAt: null,
    confirmedAt: null,
  };
}
