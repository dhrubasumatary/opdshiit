import type { Doc, Id } from "../../../convex/_generated/dataModel";
import type { ServiceDepartmentValue } from "../../../convex/lib/constants";

export type DraftBillLine = {
  key: string;
  kind: "service" | "package";
  serviceId?: Id<"services">;
  packageId?: Id<"packages">;
  code: string;
  name: string;
  department?: ServiceDepartmentValue;
  reportableCount: number;
  unitPricePaise: number;
  quantity: number;
};

export type CatalogOption = {
  key: string;
  kind: "service" | "package";
  serviceId?: Id<"services">;
  packageId?: Id<"packages">;
  code: string;
  name: string;
  subtitle: string;
  department?: ServiceDepartmentValue;
  includedCodes?: string[];
  reportableCount: number;
  pricePaise: number;
  searchBlob: string;
};

export const TOP_SIX_CODES = [
  "CBC",
  "RBS",
  "LFT",
  "KFT",
  "THYROID",
  "USG-ABD",
] as const;

export function displayFullName(patient: Doc<"patients">): string {
  return patient.title
    ? `${patient.title} ${patient.fullName}`
    : patient.fullName;
}
