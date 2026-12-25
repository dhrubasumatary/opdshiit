import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const userRoleValidator = v.union(
  v.literal("admin"),
  v.literal("reception"),
  v.literal("lab"),
  v.literal("doctor")
);

export type UserRole = "admin" | "reception" | "lab" | "doctor";

export const workflowModeValidator = v.union(
  v.literal("full_hospital"),
  v.literal("doctor_led_lab"),
  v.literal("opd_only")
);

export type WorkflowMode = "full_hospital" | "doctor_led_lab" | "opd_only";

export const patientGenderValidator = v.union(
  v.literal("male"),
  v.literal("female"),
  v.literal("other")
);

export type PatientGender = "male" | "female" | "other";

export const paymentModeValidator = v.union(
  v.literal("cash"),
  v.literal("upi"),
  v.literal("card"),
  v.literal("bank"),
  v.literal("split")
);

export type PaymentMode = "cash" | "upi" | "card" | "bank" | "split";

export const paymentLegModeValidator = v.union(
  v.literal("cash"),
  v.literal("upi"),
  v.literal("card"),
  v.literal("bank")
);

export type PaymentLegMode = "cash" | "upi" | "card" | "bank";

export const paymentLegValidator = v.object({
  mode: paymentLegModeValidator,
  amountPaise: v.number(),
  ref: v.optional(v.string()),
});

export type PaymentLeg = {
  mode: PaymentLegMode;
  amountPaise: number;
  ref?: string;
};

export const serviceDepartmentValidator = v.union(
  v.literal("opd"),
  v.literal("hematology"),
  v.literal("biochemistry"),
  v.literal("microbiology"),
  v.literal("histopathology"),
  v.literal("radiology"),
  v.literal("procedure")
);

export type ServiceDepartment =
  | "opd"
  | "hematology"
  | "biochemistry"
  | "microbiology"
  | "histopathology"
  | "radiology"
  | "procedure";

export const orderStatusValidator = v.union(
  v.literal("pending_sample"),
  v.literal("sample_collected"),
  v.literal("draft_entered"),
  v.literal("signed_off"),
  v.literal("cancelled")
);

export type OrderStatus =
  | "pending_sample"
  | "sample_collected"
  | "draft_entered"
  | "signed_off"
  | "cancelled";

export default defineSchema({
  // ---- Step 1: Staff & Audit ----
  users: defineTable({
    name: v.string(),
    username: v.string(),
    role: userRoleValidator,
    isActive: v.boolean(),
    qualification: v.optional(v.string()),
    registrationNo: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_username", ["username"])
    .index("by_role", ["role"])
    .index("by_isActive", ["isActive"])
    .index("by_role_isActive", ["role", "isActive"]),

  auditLogs: defineTable({
    actorUserId: v.optional(v.id("users")),
    actorName: v.string(),
    action: v.string(),
    targetTable: v.string(),
    targetId: v.string(),
    summary: v.string(),
    metadata: v.optional(
      v.object({
        username: v.optional(v.string()),
        role: v.optional(v.string()),
        previousRole: v.optional(v.string()),
        isActive: v.optional(v.boolean()),
        via: v.optional(v.string()),
        uhid: v.optional(v.string()),
        billNo: v.optional(v.string()),
        labNo: v.optional(v.string()),
        serviceCode: v.optional(v.string()),
        templateCode: v.optional(v.string()),
        amountPaise: v.optional(v.number()),
        reason: v.optional(v.string()),
      })
    ),
    createdAt: v.number(),
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_target", ["targetTable", "targetId", "createdAt"]),

  // ---- Atomic Sequences (UHID, BILL, LAB) ----
  sequences: defineTable({
    scopeKey: v.string(), // e.g. "UHID:2026", "BILL:20261224", "LAB:20261224"
    value: v.number(),
    updatedAt: v.number(),
  }).index("by_scopeKey", ["scopeKey"]),

  // ---- Step 2: Patients (shared family mobile allowed) ----
  patients: defineTable({
    uhid: v.string(), // Generated server-side: OPD-YYYY-NNNNN
    title: v.optional(v.string()),
    fullName: v.string(),
    mobile: v.string(), // 10-digit Indian mobile, NOT unique (family sharing)
    secondMobile: v.optional(v.string()),
    dob: v.optional(v.string()), // YYYY-MM-DD
    ageYears: v.number(),
    ageMonths: v.optional(v.number()),
    ageDays: v.optional(v.number()),
    gender: patientGenderValidator,
    category: v.string(), // Default "GENERAL"
    doctor: v.optional(v.string()),
    referredBy: v.string(), // Default "SELF"
    address: v.optional(v.string()),
    cityDistrict: v.optional(v.string()),
    state: v.string(), // Default "ASSAM"
    pinCode: v.optional(v.string()),
    nextOfKin: v.optional(v.string()),
    relation: v.optional(v.string()),
    duesPaise: v.number(), // Integer paise >= 0
    searchText: v.string(), // Normalized `${uhid} ${fullName} ${mobile}`
    isActive: v.boolean(),
    registeredDate: v.string(), // IST YYYY-MM-DD
    version: v.number(), // Optimistic lock
    idempotencyKey: v.optional(v.string()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_uhid", ["uhid"])
    .index("by_mobile", ["mobile", "isActive"])
    .index("by_registeredDate", ["registeredDate", "createdAt"])
    .index("by_idempotencyKey", ["idempotencyKey"])
    .searchIndex("search_patients", {
      searchField: "searchText",
      filterFields: ["isActive"],
    }),

  // ---- Step 3: Services, Packages, Bills & Daily Counters ----
  services: defineTable({
    code: v.string(),
    alias: v.optional(v.string()),
    name: v.string(),
    department: serviceDepartmentValidator,
    pricePaise: v.number(), // Integer paise >= 0
    sampleType: v.optional(v.string()),
    requiresReport: v.boolean(),
    isActive: v.boolean(),
    sortOrder: v.number(),
    version: v.number(),
    updatedAt: v.number(),
  })
    .index("by_code", ["code"])
    .index("by_active_sort", ["isActive", "sortOrder"])
    .index("by_active_dept", ["isActive", "department", "sortOrder"]),

  packages: defineTable({
    code: v.string(),
    alias: v.optional(v.string()),
    name: v.string(),
    serviceIds: v.array(v.id("services")),
    pricePaise: v.number(), // Integer paise >= 0
    isActive: v.boolean(),
    version: v.number(),
    updatedAt: v.number(),
  })
    .index("by_code", ["code"])
    .index("by_active", ["isActive", "name"]),

  bills: defineTable({
    billNo: v.string(), // BILL-YYYYMMDD-NNNN
    labNo: v.optional(v.string()), // LAB-YYYYMMDD-NNN if >= 1 reportable item
    patientId: v.id("patients"),
    patientSnapshot: v.object({
      uhid: v.string(),
      fullName: v.string(),
      mobile: v.string(),
      ageLabel: v.string(),
      gender: patientGenderValidator,
    }),
    businessDate: v.string(), // IST YYYY-MM-DD
    items: v.array(
      v.object({
        kind: v.union(v.literal("service"), v.literal("package")),
        refId: v.string(),
        code: v.string(),
        name: v.string(),
        department: v.string(),
        quantity: v.number(),
        unitPricePaise: v.number(),
        lineGrossPaise: v.number(),
        lineDiscountPaise: v.number(),
        lineNetPaise: v.number(),
        requiresReport: v.boolean(),
        includedServices: v.optional(
          v.array(
            v.object({
              code: v.string(),
              name: v.string(),
            })
          )
        ),
      })
    ),
    grossPaise: v.number(),
    discountPaise: v.number(),
    hasDiscount: v.optional(v.boolean()),
    discountCategory: v.optional(v.string()),
    discountApprover: v.optional(v.string()),
    homeCollector: v.optional(v.string()),
    remarks: v.optional(v.string()),
    netPaise: v.number(),
    receivedPaise: v.number(),
    duePaise: v.number(),
    paymentMode: paymentModeValidator,
    paymentRef: v.optional(v.string()),
    paymentLegs: v.optional(v.array(paymentLegValidator)),
    hideDiscountOnPrint: v.boolean(),
    packagePrintMode: v.union(v.literal("summary"), v.literal("itemized")),
    status: v.union(
      v.literal("paid"),
      v.literal("partial"),
      v.literal("cancelled")
    ),
    cancelReason: v.optional(v.string()),
    cancelledBy: v.optional(v.id("users")),
    cancelledAt: v.optional(v.number()),
    version: v.number(),
    idempotencyKey: v.string(),
    createdBy: v.id("users"),
    createdByName: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_billNo", ["billNo"])
    .index("by_patient_createdAt", ["patientId", "createdAt"])
    .index("by_businessDate_createdAt", ["businessDate", "createdAt"])
    .index("by_businessDate_status", ["businessDate", "status", "createdAt"])
    .index("by_businessDate_hasDiscount", [
      "businessDate",
      "hasDiscount",
      "createdAt",
    ])
    .index("by_status_createdAt", ["status", "createdAt"])
    .index("by_idempotencyKey", ["idempotencyKey"]),

  dailyCounters: defineTable({
    businessDate: v.string(), // IST YYYY-MM-DD
    billCount: v.number(),
    cancelledCount: v.number(),
    grossPaise: v.number(),
    discountPaise: v.number(),
    netPaise: v.number(),
    collectedPaise: v.number(),
    oldDuesCollectedPaise: v.optional(v.number()),
    duePaise: v.number(),
    cancelledPaise: v.number(),
    byPaymentMode: v.object({
      cash: v.number(),
      upi: v.number(),
      card: v.number(),
      bank: v.number(),
      split: v.number(),
    }),
    updatedAt: v.number(),
  }).index("by_businessDate", ["businessDate"]),

  // ---- Step 6: Later-Day Due Settlements ----
  duePayments: defineTable({
    billId: v.id("bills"),
    billNo: v.string(),
    patientId: v.id("patients"),
    businessDate: v.string(), // IST YYYY-MM-DD of collection
    amountPaise: v.number(), // Positive integer paise
    paymentMode: paymentModeValidator,
    paymentRef: v.optional(v.string()),
    paymentLegs: v.optional(v.array(paymentLegValidator)),
    idempotencyKey: v.string(),
    collectedBy: v.id("users"),
    collectedByName: v.string(),
    createdAt: v.number(),
  })
    .index("by_billId", ["billId", "createdAt"])
    .index("by_patient_createdAt", ["patientId", "createdAt"])
    .index("by_businessDate", ["businessDate", "createdAt"])
    .index("by_idempotencyKey", ["idempotencyKey"]),

  // ---- Step 4: Orders & Sample Collection ----
  orders: defineTable({
    billId: v.id("bills"),
    billNo: v.string(),
    labNo: v.string(),
    caseNo: v.optional(v.string()),
    patientId: v.id("patients"),
    patientSnapshot: v.object({
      uhid: v.string(),
      fullName: v.string(),
      ageLabel: v.string(),
      gender: patientGenderValidator,
      mobile: v.string(),
      referredBy: v.string(),
    }),
    serviceId: v.id("services"),
    serviceCode: v.string(),
    serviceName: v.string(),
    department: serviceDepartmentValidator,
    sampleType: v.optional(v.string()),
    businessDate: v.string(), // IST YYYY-MM-DD
    status: orderStatusValidator,
    sampleCollectedAt: v.optional(v.number()),
    sampleCollectedBy: v.optional(v.id("users")),
    sampleCollectedByName: v.optional(v.string()),
    signedOffAt: v.optional(v.number()),
    signedOffBy: v.optional(v.id("users")),
    signedOffByName: v.optional(v.string()),
    version: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_billId", ["billId"])
    .index("by_labNo", ["labNo"])
    .index("by_businessDate", ["businessDate", "createdAt"])
    .index("by_businessDate_status", ["businessDate", "status", "createdAt"])
    .index("by_businessDate_dept", ["businessDate", "department", "createdAt"])
    .index("by_businessDate_dept_status", [
      "businessDate",
      "department",
      "status",
      "createdAt",
    ])
    .index("by_status_businessDate", ["status", "businessDate"])
    .index("by_patient_createdAt", ["patientId", "createdAt"]),

  // ---- Step 5: Report Templates & Immutable Report Versions ----
  reportTemplates: defineTable({
    code: v.string(),
    name: v.string(),
    department: serviceDepartmentValidator,
    serviceCode: v.optional(v.string()),
    contentHtml: v.string(),
    isActive: v.boolean(),
    version: v.number(),
    updatedAt: v.number(),
  })
    .index("by_code", ["code"])
    .index("by_active_dept", ["isActive", "department"])
    .index("by_serviceCode", ["serviceCode", "isActive"]),

  reportVersions: defineTable({
    orderId: v.id("orders"),
    versionNumber: v.number(),
    previousVersionId: v.optional(v.id("reportVersions")),
    status: v.union(v.literal("draft"), v.literal("signed_off")),
    isAmendment: v.boolean(),
    amendmentReason: v.optional(v.string()),
    templateCode: v.optional(v.string()),
    contentHtml: v.string(),
    unverifiedOcrRowIds: v.optional(v.array(v.string())),
    enteredBy: v.id("users"),
    enteredByName: v.string(),
    enteredAt: v.number(),
    signedOffBy: v.optional(v.id("users")),
    signedOffByName: v.optional(v.string()),
    signedOffQualification: v.optional(v.string()),
    signedOffRegistrationNo: v.optional(v.string()),
    signedOffAt: v.optional(v.number()),
  }).index("by_order_version", ["orderId", "versionNumber"]),

  // ---- Phase D: Offline Analyzer PDF / Photo Attachments ----
  caseAttachments: defineTable({
    labNo: v.string(),
    patientId: v.id("patients"),
    storageId: v.id("_storage"),
    fileName: v.string(),
    mimeType: v.string(),
    sizeBytes: v.number(),
    uploadedBy: v.id("users"),
    uploadedByName: v.string(),
    createdAt: v.number(),
  })
    .index("by_labNo", ["labNo", "createdAt"])
    .index("by_storageId", ["storageId"]),

  // ---- Phase B: Configurable Hospital Branding & Print Defaults ----
  facilitySettings: defineTable({
    key: v.literal("default"),
    hospitalName: v.string(),
    tagline: v.optional(v.string()),
    addressLines: v.array(v.string()),
    cityStatePin: v.string(),
    phone: v.string(),
    email: v.optional(v.string()),
    website: v.optional(v.string()),
    registrationNo: v.optional(v.string()),
    gstin: v.optional(v.string()),
    accreditationLine: v.optional(v.string()),
    logoStorageId: v.optional(v.id("_storage")),
    reportFooterNote: v.string(),
    receiptFooterNote: v.string(),
    showDiscountApproverOnPatientCopy: v.boolean(),
    defaultReceiptPaper: v.union(
      v.literal("a5"),
      v.literal("thermal80"),
      v.literal("a4")
    ),
    defaultLetterheadMode: v.union(
      v.literal("digital"),
      v.literal("preprinted")
    ),
    preprintedTopMarginMm: v.number(),
    pcpndtDeclaration: v.optional(v.string()),
    workflowMode: v.optional(workflowModeValidator),
    upiVpa: v.optional(v.string()),
    upiPayeeName: v.optional(v.string()),
    upiMerchantMode: v.optional(v.boolean()),
    upiMc: v.optional(v.string()),
    updatedBy: v.optional(v.id("users")),
    updatedAt: v.number(),
  }).index("by_key", ["key"]),
});
