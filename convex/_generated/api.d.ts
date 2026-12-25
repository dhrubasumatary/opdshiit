/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as attachments from "../attachments.js";
import type * as auth from "../auth.js";
import type * as bills from "../bills.js";
import type * as collection from "../collection.js";
import type * as facility from "../facility.js";
import type * as lib_accounts from "../lib/accounts.js";
import type * as lib_audit from "../lib/audit.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_constants from "../lib/constants.js";
import type * as lib_counters from "../lib/counters.js";
import type * as lib_dates from "../lib/dates.js";
import type * as lib_html from "../lib/html.js";
import type * as lib_money from "../lib/money.js";
import type * as lib_payments from "../lib/payments.js";
import type * as lib_sequences from "../lib/sequences.js";
import type * as orders from "../orders.js";
import type * as packages from "../packages.js";
import type * as patients from "../patients.js";
import type * as reports from "../reports.js";
import type * as seed from "../seed.js";
import type * as services from "../services.js";
import type * as templates from "../templates.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  attachments: typeof attachments;
  auth: typeof auth;
  bills: typeof bills;
  collection: typeof collection;
  facility: typeof facility;
  "lib/accounts": typeof lib_accounts;
  "lib/audit": typeof lib_audit;
  "lib/auth": typeof lib_auth;
  "lib/constants": typeof lib_constants;
  "lib/counters": typeof lib_counters;
  "lib/dates": typeof lib_dates;
  "lib/html": typeof lib_html;
  "lib/money": typeof lib_money;
  "lib/payments": typeof lib_payments;
  "lib/sequences": typeof lib_sequences;
  orders: typeof orders;
  packages: typeof packages;
  patients: typeof patients;
  reports: typeof reports;
  seed: typeof seed;
  services: typeof services;
  templates: typeof templates;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
  authUsername: import("@convex-dev/auth/components/username/_generated/component.js").ComponentApi<"authUsername">;
};
