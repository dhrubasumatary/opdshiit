import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { env, internalMutation } from "./_generated/server";
import { createStaffAccount } from "./lib/accounts";
import { stripRoleSuffix, type AppRole } from "./lib/constants";
import { applyDailyCounterDelta } from "./lib/counters";
import { compactDateKey, getIstYear, toIstBusinessDate } from "./lib/dates";
import { formatBillNo, formatLabNo, formatUhid, nextSequence } from "./lib/sequences";
import { DEFAULT_FACILITY_SETTINGS } from "./facility";
import { type ServiceDepartment } from "./schema";

const INITIAL_USERS: ReadonlyArray<{
  name: string;
  username: string;
  role: AppRole;
}> = [
  { name: "Ananya Das", username: "admin", role: "admin" },
  { name: "Rahul Bora", username: "reception", role: "reception" },
  { name: "Priya Kalita", username: "lab", role: "lab" },
  { name: "Dr. Vikram Sen", username: "doctor", role: "doctor" },
];

const SEED_SERVICES: ReadonlyArray<{
  code: string;
  name: string;
  department: ServiceDepartment;
  pricePaise: number;
  sampleType?: string;
  requiresReport: boolean;
  alias: string;
  sortOrder: number;
}> = [
  { code: "OPD-GEN", name: "OPD General Consultation", department: "opd", pricePaise: 30000, requiresReport: false, alias: "consult opd doctor general", sortOrder: 10 },
  { code: "OPD-MED", name: "Medicine Specialist Consultation", department: "opd", pricePaise: 50000, requiresReport: false, alias: "physician medicine specialist", sortOrder: 20 },
  { code: "OPD-GYN", name: "Gynaecology Consultation", department: "opd", pricePaise: 50000, requiresReport: false, alias: "obgyn gynae maternity", sortOrder: 30 },
  { code: "OPD-PED", name: "Paediatrics Consultation", department: "opd", pricePaise: 45000, requiresReport: false, alias: "child baby pediatric", sortOrder: 40 },
  { code: "CBC", name: "Complete Blood Count (CBC)", department: "hematology", pricePaise: 35000, sampleType: "EDTA Blood", requiresReport: true, alias: "blood count hb hemogram", sortOrder: 50 },
  { code: "ESR", name: "Erythrocyte Sedimentation Rate (ESR)", department: "hematology", pricePaise: 12000, sampleType: "EDTA Blood", requiresReport: true, alias: "esr sed rate", sortOrder: 60 },
  { code: "BG-RH", name: "Blood Grouping & Rh Typing", department: "hematology", pricePaise: 15000, sampleType: "EDTA Blood", requiresReport: true, alias: "blood group abo rh", sortOrder: 70 },
  { code: "FBS", name: "Fasting Blood Sugar (FBS)", department: "biochemistry", pricePaise: 10000, sampleType: "Fluoride Plasma", requiresReport: true, alias: "glucose fasting sugar", sortOrder: 80 },
  { code: "PPBS", name: "Post Prandial Blood Sugar (PPBS)", department: "biochemistry", pricePaise: 10000, sampleType: "Fluoride Plasma", requiresReport: true, alias: "pp sugar glucose", sortOrder: 90 },
  { code: "RBS", name: "Random Blood Sugar (RBS)", department: "biochemistry", pricePaise: 10000, sampleType: "Fluoride Plasma", requiresReport: true, alias: "random sugar glucose", sortOrder: 100 },
  { code: "HBA1C", name: "HbA1c (Glycated Hemoglobin)", department: "biochemistry", pricePaise: 55000, sampleType: "EDTA Blood", requiresReport: true, alias: "diabetes a1c glycated", sortOrder: 110 },
  { code: "LFT", name: "Liver Function Test (LFT)", department: "biochemistry", pricePaise: 65000, sampleType: "Serum (SST)", requiresReport: true, alias: "liver bilirubin sgot sgpt", sortOrder: 120 },
  { code: "KFT", name: "Kidney Function Test (KFT)", department: "biochemistry", pricePaise: 60000, sampleType: "Serum (SST)", requiresReport: true, alias: "renal rft urea creatinine", sortOrder: 130 },
  { code: "LIPID", name: "Lipid Profile", department: "biochemistry", pricePaise: 70000, sampleType: "Serum (SST)", requiresReport: true, alias: "cholesterol hdl ldl tg", sortOrder: 140 },
  { code: "THYROID", name: "Thyroid Profile (T3, T4, TSH)", department: "biochemistry", pricePaise: 75000, sampleType: "Serum (SST)", requiresReport: true, alias: "tft t3 t4 tsh", sortOrder: 150 },
  { code: "ELEC", name: "Serum Electrolytes (Na, K, Cl)", department: "biochemistry", pricePaise: 45000, sampleType: "Serum (SST)", requiresReport: true, alias: "sodium potassium chloride", sortOrder: 160 },
  { code: "URINE-RE", name: "Urine Routine & Microscopy", department: "microbiology", pricePaise: 15000, sampleType: "Urine", requiresReport: true, alias: "urine routine re me", sortOrder: 170 },
  { code: "WIDAL", name: "Widal Test (Slide / Tube)", department: "microbiology", pricePaise: 20000, sampleType: "Serum (SST)", requiresReport: true, alias: "typhoid fever widal", sortOrder: 180 },
  { code: "USG-ABD", name: "USG Whole Abdomen", department: "radiology", pricePaise: 120000, sampleType: "Ultrasound", requiresReport: true, alias: "ultrasound abdomen sonography", sortOrder: 190 },
  { code: "USG-KUB", name: "USG KUB", department: "radiology", pricePaise: 100000, sampleType: "Ultrasound", requiresReport: true, alias: "ultrasound kidney urinary", sortOrder: 200 },
  { code: "CXR-PA", name: "Digital X-Ray Chest PA", department: "radiology", pricePaise: 45000, sampleType: "Radiology", requiresReport: true, alias: "chest xray x-ray", sortOrder: 210 },
  { code: "ECG", name: "12-Lead ECG", department: "procedure", pricePaise: 30000, requiresReport: true, alias: "ekg heart ecg", sortOrder: 220 },
  { code: "HISTO-SM", name: "Histopathology Biopsy (Small Specimen)", department: "histopathology", pricePaise: 150000, sampleType: "Formalin Biopsy", requiresReport: true, alias: "biopsy gall bladder tissue", sortOrder: 230 },
];

const SEED_PACKAGES: ReadonlyArray<{
  code: string;
  name: string;
  serviceCodes: ReadonlyArray<string>;
  pricePaise: number;
  alias: string;
}> = [
  { code: "PKG-FEVER", name: "Fever Screening Profile", serviceCodes: ["CBC", "LFT", "URINE-RE", "WIDAL"], pricePaise: 110000, alias: "fever profile package" },
  { code: "PKG-DIAB", name: "Diabetes Care Panel", serviceCodes: ["FBS", "PPBS", "HBA1C", "KFT", "URINE-RE"], pricePaise: 125000, alias: "diabetes sugar panel package" },
  { code: "PKG-BASIC", name: "Basic Health Checkup", serviceCodes: ["CBC", "LFT", "KFT", "LIPID", "HBA1C"], pricePaise: 240000, alias: "basic health checkup package" },
  { code: "PKG-FULL", name: "Master Health Checkup", serviceCodes: ["CBC", "LFT", "KFT", "LIPID", "THYROID", "HBA1C", "URINE-RE", "ECG"], pricePaise: 320000, alias: "master full health checkup package" },
];

const SEED_TEMPLATES: ReadonlyArray<{
  code: string;
  name: string;
  department: ServiceDepartment;
  serviceCode: string;
  contentHtml: string;
}> = [
  {
    code: "TPL-CBC",
    name: "Complete Blood Count (CBC)",
    department: "hematology",
    serviceCode: "CBC",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>Hemoglobin (Hb)</td><td></td><td>g/dL</td><td>M: 13.0 – 17.0 | F: 12.0 – 15.0</td></tr>
<tr><td>Total Leukocyte Count (TLC / WBC)</td><td></td><td>/µL</td><td>4,000 – 11,000</td></tr>
<tr><td>Red Blood Cell Count (RBC)</td><td></td><td>million/µL</td><td>M: 4.5 – 5.5 | F: 3.8 – 4.8</td></tr>
<tr><td>Packed Cell Volume (PCV / HCT)</td><td></td><td>%</td><td>M: 40 – 50 | F: 36 – 46</td></tr>
<tr><td>MCV</td><td></td><td>fL</td><td>83 – 101</td></tr>
<tr><td>MCH</td><td></td><td>pg</td><td>27 – 32</td></tr>
<tr><td>MCHC</td><td></td><td>g/dL</td><td>31.5 – 34.5</td></tr>
<tr><td>Platelet Count</td><td></td><td>/µL</td><td>1,50,000 – 4,10,000</td></tr>
<tr><td>Neutrophils</td><td></td><td>%</td><td>40 – 80</td></tr>
<tr><td>Lymphocytes</td><td></td><td>%</td><td>20 – 40</td></tr>
<tr><td>Monocytes</td><td></td><td>%</td><td>2 – 10</td></tr>
<tr><td>Eosinophils</td><td></td><td>%</td><td>1 – 6</td></tr>
<tr><td>Basophils</td><td></td><td>%</td><td>0 – 2</td></tr>
</tbody>
</table>
<p><em>Method: Automated Hematology Analyzer (EDTA Whole Blood)</em></p>`,
  },
  {
    code: "TPL-LFT",
    name: "Liver Function Test (LFT)",
    department: "biochemistry",
    serviceCode: "LFT",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>Total Bilirubin</td><td></td><td>mg/dL</td><td>0.2 – 1.2</td></tr>
<tr><td>Direct (Conjugated) Bilirubin</td><td></td><td>mg/dL</td><td>0.0 – 0.3</td></tr>
<tr><td>Indirect Bilirubin</td><td></td><td>mg/dL</td><td>0.2 – 0.9</td></tr>
<tr><td>SGOT (AST)</td><td></td><td>U/L</td><td>Up to 40</td></tr>
<tr><td>SGPT (ALT)</td><td></td><td>U/L</td><td>Up to 41</td></tr>
<tr><td>Alkaline Phosphatase (ALP)</td><td></td><td>U/L</td><td>40 – 130</td></tr>
<tr><td>Total Protein</td><td></td><td>g/dL</td><td>6.4 – 8.3</td></tr>
<tr><td>Serum Albumin</td><td></td><td>g/dL</td><td>3.5 – 5.2</td></tr>
<tr><td>Serum Globulin</td><td></td><td>g/dL</td><td>2.0 – 3.5</td></tr>
<tr><td>A/G Ratio</td><td></td><td>ratio</td><td>1.1 – 2.2</td></tr>
</tbody>
</table>`,
  },
  {
    code: "TPL-KFT",
    name: "Kidney Function Test (KFT)",
    department: "biochemistry",
    serviceCode: "KFT",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>Blood Urea</td><td></td><td>mg/dL</td><td>15 – 45</td></tr>
<tr><td>Blood Urea Nitrogen (BUN)</td><td></td><td>mg/dL</td><td>7 – 20</td></tr>
<tr><td>Serum Creatinine</td><td></td><td>mg/dL</td><td>M: 0.7 – 1.3 | F: 0.6 – 1.1</td></tr>
<tr><td>Serum Uric Acid</td><td></td><td>mg/dL</td><td>M: 3.5 – 7.2 | F: 2.6 – 6.0</td></tr>
<tr><td>Serum Sodium (Na⁺)</td><td></td><td>mmol/L</td><td>136 – 145</td></tr>
<tr><td>Serum Potassium (K⁺)</td><td></td><td>mmol/L</td><td>3.5 – 5.1</td></tr>
</tbody>
</table>`,
  },
  {
    code: "TPL-LIPID",
    name: "Lipid Profile",
    department: "biochemistry",
    serviceCode: "LIPID",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Desirable Reference Interval</th></tr></thead>
<tbody>
<tr><td>Total Cholesterol</td><td></td><td>mg/dL</td><td>&lt; 200</td></tr>
<tr><td>Serum Triglycerides</td><td></td><td>mg/dL</td><td>&lt; 150</td></tr>
<tr><td>HDL Cholesterol</td><td></td><td>mg/dL</td><td>&gt; 40 (M) | &gt; 50 (F)</td></tr>
<tr><td>LDL Cholesterol</td><td></td><td>mg/dL</td><td>&lt; 100 (Optimal)</td></tr>
<tr><td>VLDL Cholesterol</td><td></td><td>mg/dL</td><td>&lt; 30</td></tr>
<tr><td>Total Cholesterol / HDL Ratio</td><td></td><td>ratio</td><td>&lt; 4.5</td></tr>
</tbody>
</table>`,
  },
  {
    code: "TPL-THYROID",
    name: "Thyroid Profile (T3, T4, TSH)",
    department: "biochemistry",
    serviceCode: "THYROID",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>Total T3</td><td></td><td>ng/mL</td><td>0.8 – 2.0</td></tr>
<tr><td>Total T4</td><td></td><td>µg/dL</td><td>5.1 – 14.1</td></tr>
<tr><td>TSH (Ultrasensitive)</td><td></td><td>µIU/mL</td><td>0.27 – 4.20</td></tr>
</tbody>
</table>`,
  },
  {
    code: "TPL-URINE",
    name: "Urine Routine & Microscopy",
    department: "microbiology",
    serviceCode: "URINE-RE",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>Colour / Appearance</td><td></td><td>—</td><td>Pale Yellow / Clear</td></tr>
<tr><td>Specific Gravity</td><td></td><td>—</td><td>1.005 – 1.030</td></tr>
<tr><td>pH</td><td></td><td>—</td><td>5.0 – 8.0</td></tr>
<tr><td>Urine Protein (Albumin)</td><td></td><td>—</td><td>Nil</td></tr>
<tr><td>Urine Glucose (Sugar)</td><td></td><td>—</td><td>Nil</td></tr>
<tr><td>Ketone Bodies</td><td></td><td>—</td><td>Nil</td></tr>
<tr><td>Pus Cells (WBC)</td><td></td><td>/hpf</td><td>0 – 5</td></tr>
<tr><td>Red Blood Cells (RBC)</td><td></td><td>/hpf</td><td>0 – 2</td></tr>
<tr><td>Epithelial Cells</td><td></td><td>/hpf</td><td>0 – 5</td></tr>
<tr><td>Casts / Crystals</td><td></td><td>—</td><td>Absent</td></tr>
</tbody>
</table>`,
  },
  {
    code: "TPL-HISTO-SM",
    name: "Histopathology Biopsy (Small Specimen)",
    department: "histopathology",
    serviceCode: "HISTO-SM",
    contentHtml: `<h3>Specimen</h3>
<p>[Enter specimen received in 10% buffered formalin]</p>
<h3>Gross Findings</h3>
<p>[Describe dimensions, external surface, cut surface, and wall thickness]</p>
<h3>Section</h3>
<p>[Representative sections submitted for routine paraffin processing and H&amp;E staining]</p>
<h3>Microscopic Findings</h3>
<p>[Describe mucosal architecture, inflammatory infiltrate, cellular atypia, or margins]</p>
<h3>Diagnosis</h3>
<p><strong>[FINAL HISTOPATHOLOGICAL DIAGNOSIS]</strong></p>`,
  },
  {
    code: "TPL-USG-ABD",
    name: "USG Whole Abdomen",
    department: "radiology",
    serviceCode: "USG-ABD",
    contentHtml: `<p><strong>Liver:</strong> Normal in size and echotexture. No focal lesion seen. Intrahepatic biliary radicles are not dilated.</p>
<p><strong>Gall Bladder:</strong> Normally distended with normal wall thickness. No calculus or mass lesion seen.</p>
<p><strong>Common Bile Duct &amp; Portal Vein:</strong> Normal in calibre.</p>
<p><strong>Pancreas &amp; Spleen:</strong> Normal in size and echotexture. No focal lesion.</p>
<p><strong>Kidneys:</strong> Both kidneys are normal in size, shape, and echotexture with preserved corticomedullary differentiation. No calculus or hydronephrosis.</p>
<p><strong>Urinary Bladder:</strong> Well distended with normal wall thickness. No intraluminal calculus or mass.</p>
<p><strong>Peritoneum:</strong> No free fluid seen in the peritoneal cavity.</p>
<h3>Impression</h3>
<p><strong>Normal sonographic study of the whole abdomen.</strong></p>`,
  },
  {
    code: "TPL-CXR-PA",
    name: "Digital X-Ray Chest PA",
    department: "radiology",
    serviceCode: "CXR-PA",
    contentHtml: `<p><strong>Lung Fields:</strong> Both lung fields are clear. No focal consolidation, collapse, or mass lesion seen.</p>
<p><strong>Hila &amp; Mediastinum:</strong> Trachea is central. Mediastinal and hilar contours appear normal.</p>
<p><strong>Heart:</strong> Cardiothoracic ratio is within normal limits.</p>
<p><strong>Pleura &amp; Diaphragm:</strong> Both domes of diaphragm are smooth. Costophrenic angles are clear.</p>
<p><strong>Bony Cage:</strong> Visualized ribs and thoracic spine appear normal.</p>
<h3>Impression</h3>
<p><strong>No significant radiographic abnormality detected.</strong></p>`,
  },
  {
    code: "TPL-ESR",
    name: "Erythrocyte Sedimentation Rate (ESR)",
    department: "hematology",
    serviceCode: "ESR",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>ESR (1st Hour)</td><td></td><td>mm/hr</td><td>M: 0 – 15 | F: 0 – 20</td></tr>
</tbody>
</table>
<p><em>Method: Westergren Method (EDTA Whole Blood)</em></p>`,
  },
  {
    code: "TPL-BG-RH",
    name: "Blood Grouping & Rh Typing",
    department: "hematology",
    serviceCode: "BG-RH",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Reference</th></tr></thead>
<tbody>
<tr><td>ABO Blood Group</td><td></td><td>—</td><td>A / B / AB / O</td></tr>
<tr><td>Rh (D) Typing</td><td></td><td>—</td><td>Positive / Negative</td></tr>
</tbody>
</table>
<p><em>Method: Forward &amp; Reverse Slide/Tube Agglutination</em></p>`,
  },
  {
    code: "TPL-FBS",
    name: "Fasting Blood Sugar (FBS)",
    department: "biochemistry",
    serviceCode: "FBS",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>Glucose — Fasting</td><td></td><td>mg/dL</td><td>70 – 100</td></tr>
</tbody>
</table>
<p><em>Method: GOD-POD (Fluoride Plasma)</em></p>`,
  },
  {
    code: "TPL-PPBS",
    name: "Post Prandial Blood Sugar (PPBS)",
    department: "biochemistry",
    serviceCode: "PPBS",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>Glucose — Post Prandial (2 hr)</td><td></td><td>mg/dL</td><td>70 – 140</td></tr>
</tbody>
</table>
<p><em>Method: GOD-POD (Fluoride Plasma)</em></p>`,
  },
  {
    code: "TPL-RBS",
    name: "Random Blood Sugar (RBS)",
    department: "biochemistry",
    serviceCode: "RBS",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>Glucose — Random</td><td></td><td>mg/dL</td><td>70 – 140</td></tr>
</tbody>
</table>
<p><em>Method: GOD-POD (Fluoride Plasma)</em></p>`,
  },
  {
    code: "TPL-HBA1C",
    name: "HbA1c (Glycated Hemoglobin)",
    department: "biochemistry",
    serviceCode: "HBA1C",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>HbA1c (NGSP)</td><td></td><td>%</td><td>4.0 – 5.6</td></tr>
<tr><td>Estimated Average Glucose (eAG)</td><td></td><td>mg/dL</td><td>&lt; 117</td></tr>
</tbody>
</table>
<p><em>Reference: Normal &lt; 5.7% · Prediabetes 5.7 – 6.4% · Diabetes ≥ 6.5% (Method: HPLC)</em></p>`,
  },
  {
    code: "TPL-ELEC",
    name: "Serum Electrolytes (Na, K, Cl)",
    department: "biochemistry",
    serviceCode: "ELEC",
    contentHtml: `<table>
<thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead>
<tbody>
<tr><td>Serum Sodium (Na⁺)</td><td></td><td>mmol/L</td><td>136 – 145</td></tr>
<tr><td>Serum Potassium (K⁺)</td><td></td><td>mmol/L</td><td>3.5 – 5.1</td></tr>
<tr><td>Serum Chloride (Cl⁻)</td><td></td><td>mmol/L</td><td>98 – 107</td></tr>
</tbody>
</table>
<p><em>Method: Direct ISE (Serum)</em></p>`,
  },
  {
    code: "TPL-WIDAL",
    name: "Widal Test (Slide / Tube)",
    department: "microbiology",
    serviceCode: "WIDAL",
    contentHtml: `<table>
<thead><tr><th>Antigen</th><th>Titre Result</th><th>Unit</th><th>Reference</th></tr></thead>
<tbody>
<tr><td>Salmonella Typhi O</td><td></td><td>titre</td><td>&lt; 1:80</td></tr>
<tr><td>Salmonella Typhi H</td><td></td><td>titre</td><td>&lt; 1:80</td></tr>
<tr><td>Salmonella Paratyphi AH</td><td></td><td>titre</td><td>&lt; 1:80</td></tr>
<tr><td>Salmonella Paratyphi BH</td><td></td><td>titre</td><td>&lt; 1:80</td></tr>
</tbody>
</table>
<p><em>Significant titre: ≥ 1:160 for O/H antigens in endemic areas; correlate clinically.</em></p>`,
  },
  {
    code: "TPL-USG-KUB",
    name: "USG KUB",
    department: "radiology",
    serviceCode: "USG-KUB",
    contentHtml: `<p><strong>Right Kidney:</strong> Normal in size, shape, and echotexture with preserved corticomedullary differentiation. No calculus or hydronephrosis.</p>
<p><strong>Left Kidney:</strong> Normal in size, shape, and echotexture with preserved corticomedullary differentiation. No calculus or hydronephrosis.</p>
<p><strong>Ureters:</strong> Not dilated bilaterally.</p>
<p><strong>Urinary Bladder:</strong> Adequately distended with normal wall thickness. No intraluminal calculus or mass. Post-void residual urine within normal limits.</p>
<h3>Impression</h3>
<p><strong>Normal sonographic study of the KUB region.</strong></p>`,
  },
  {
    code: "TPL-ECG",
    name: "12-Lead ECG",
    department: "procedure",
    serviceCode: "ECG",
    contentHtml: `<p><strong>Rhythm:</strong> Regular sinus rhythm</p>
<p><strong>Heart Rate:</strong> ___ bpm</p>
<p><strong>P Wave / PR Interval:</strong> Normal</p>
<p><strong>QRS Complex / Axis:</strong> Normal duration and axis</p>
<p><strong>ST Segment &amp; T Wave:</strong> No significant ST-T changes</p>
<h3>Impression</h3>
<p><strong>Normal 12-lead ECG. Correlate clinically.</strong></p>`,
  },
];

/**
 * Seeds fake admin, reception, lab, and doctor users idempotently.
 */
export const seedInitialUsers = internalMutation({
  args: {
    password: v.optional(v.string()),
  },
  returns: v.array(
    v.object({
      username: v.string(),
      role: v.string(),
      status: v.union(v.literal("created"), v.literal("skipped")),
    })
  ),
  handler: async (ctx, args) => {
    const password = args.password ?? env.SEED_USER_PASSWORD;
    if (!password) {
      throw new ConvexError(
        "Missing password. Pass {\"password\":\"...\"} to npx convex run seed:seedInitialUsers or set SEED_USER_PASSWORD via npx convex env set."
      );
    }

    const results: Array<{
      username: string;
      role: string;
      status: "created" | "skipped";
    }> = [];

    for (const user of INITIAL_USERS) {
      const existing = await ctx.db
        .query("users")
        .withIndex("by_username", (q) => q.eq("username", user.username))
        .unique();

      if (existing !== null) {
        const cleanedName = stripRoleSuffix(existing.name);
        const patch: {
          name?: string;
          qualification?: string;
          registrationNo?: string;
          updatedAt?: number;
        } = {};
        if (cleanedName !== existing.name) {
          patch.name = cleanedName;
        }
        if (
          user.role === "doctor" &&
          (!existing.qualification || !existing.registrationNo)
        ) {
          patch.qualification = existing.qualification || "MD Pathology";
          patch.registrationNo = existing.registrationNo || "AMC-2019-04821";
        }
        if (Object.keys(patch).length > 0) {
          patch.updatedAt = Date.now();
          await ctx.db.patch("users", existing._id, patch);
        }
        results.push({
          username: user.username,
          role: user.role,
          status: "skipped",
        });
        continue;
      }

      await createStaffAccount(ctx, {
        name: user.name,
        username: user.username,
        password,
        role: user.role,
        qualification: user.role === "doctor" ? "MD Pathology" : undefined,
        registrationNo: user.role === "doctor" ? "AMC-2019-04821" : undefined,
        actorName: "System (seed)",
        via: "seed_script",
      });

      results.push({
        username: user.username,
        role: user.role,
        status: "created",
      });
    }

    return results;
  },
});

/**
 * Seeds the fake Assam hospital service & package catalog idempotently.
 */
export const seedCatalog = internalMutation({
  args: {},
  returns: v.object({
    servicesCreated: v.number(),
    servicesSkipped: v.number(),
    packagesCreated: v.number(),
    packagesSkipped: v.number(),
  }),
  handler: async (ctx) => {
    const now = Date.now();
    const serviceIdByCode = new Map<string, Id<"services">>();
    let servicesCreated = 0;
    let servicesSkipped = 0;

    for (const svc of SEED_SERVICES) {
      const existing = await ctx.db
        .query("services")
        .withIndex("by_code", (q) => q.eq("code", svc.code))
        .unique();
      if (existing !== null) {
        serviceIdByCode.set(svc.code, existing._id);
        servicesSkipped += 1;
        continue;
      }
      const id = await ctx.db.insert("services", {
        code: svc.code,
        alias: svc.alias,
        name: svc.name,
        department: svc.department,
        pricePaise: svc.pricePaise,
        sampleType: svc.sampleType,
        requiresReport: svc.requiresReport,
        isActive: true,
        sortOrder: svc.sortOrder,
        version: 1,
        updatedAt: now,
      });
      serviceIdByCode.set(svc.code, id);
      servicesCreated += 1;
    }

    let packagesCreated = 0;
    let packagesSkipped = 0;

    for (const pkg of SEED_PACKAGES) {
      const existing = await ctx.db
        .query("packages")
        .withIndex("by_code", (q) => q.eq("code", pkg.code))
        .unique();
      if (existing !== null) {
        packagesSkipped += 1;
        continue;
      }
      const serviceIds = pkg.serviceCodes
        .map((code) => serviceIdByCode.get(code))
        .filter((id): id is Id<"services"> => id !== undefined);
      await ctx.db.insert("packages", {
        code: pkg.code,
        alias: pkg.alias,
        name: pkg.name,
        serviceIds,
        pricePaise: pkg.pricePaise,
        isActive: true,
        version: 1,
        updatedAt: now,
      });
      packagesCreated += 1;
    }

    return {
      servicesCreated,
      servicesSkipped,
      packagesCreated,
      packagesSkipped,
    };
  },
});

/**
 * Seeds the 9 fake clinical report templates idempotently.
 */
export const seedTemplates = internalMutation({
  args: {},
  returns: v.object({
    created: v.number(),
    skipped: v.number(),
  }),
  handler: async (ctx) => {
    const now = Date.now();
    let created = 0;
    let skipped = 0;

    for (const tpl of SEED_TEMPLATES) {
      const existing = await ctx.db
        .query("reportTemplates")
        .withIndex("by_code", (q) => q.eq("code", tpl.code))
        .unique();
      if (existing !== null) {
        skipped += 1;
        continue;
      }
      await ctx.db.insert("reportTemplates", {
        code: tpl.code,
        name: tpl.name,
        department: tpl.department,
        serviceCode: tpl.serviceCode,
        contentHtml: tpl.contentHtml,
        isActive: true,
        version: 1,
        updatedAt: now,
      });
      created += 1;
    }

    return { created, skipped };
  },
});

/**
 * Seeds clearly fake hospital branding & print defaults idempotently.
 */
export const seedFacilitySettings = internalMutation({
  args: {},
  returns: v.object({
    status: v.union(v.literal("created"), v.literal("skipped")),
  }),
  handler: async (ctx) => {
    const existing = await ctx.db
      .query("facilitySettings")
      .withIndex("by_key", (q) => q.eq("key", "default"))
      .unique();
    if (existing !== null) {
      return { status: "skipped" as const };
    }
    await ctx.db.insert("facilitySettings", {
      ...DEFAULT_FACILITY_SETTINGS,
      updatedAt: Date.now(),
    });
    return { status: "created" as const };
  },
});

/**
 * One-shot cleanup removing legacy " (Admin|Reception|Lab|Doctor)" suffixes from user rows.
 */
export const cleanupLegacyUserNames = internalMutation({
  args: {},
  returns: v.object({ updated: v.number() }),
  handler: async (ctx) => {
    const users = await ctx.db.query("users").take(200);
    let updated = 0;
    const now = Date.now();
    for (const user of users) {
      const cleaned = stripRoleSuffix(user.name);
      if (cleaned !== user.name) {
        await ctx.db.patch("users", user._id, { name: cleaned, updatedAt: now });
        updated += 1;
      }
    }
    return { updated };
  },
});

/**
 * CLI-only idempotent demo day seed (fake data only).
 * Creates 4 fake patients (shared family mobile), 1 OPD-only bill, and 4 lab/rad cases
 * spanning pending_sample, sample_collected, draft_entered, and signed_off + partial due.
 */
export const seedDemoDay = internalMutation({
  args: {
    businessDate: v.optional(v.string()),
  },
  returns: v.object({
    businessDate: v.string(),
    patientsCreated: v.number(),
    billsCreated: v.number(),
    ordersCreated: v.number(),
    skipped: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const businessDate = args.businessDate ?? toIstBusinessDate();
    const dateKey = compactDateKey(businessDate);
    const year = Number(businessDate.slice(0, 4)) || getIstYear();
    const markerKey = `demo-${businessDate}-b1`;

    const existingMarker = await ctx.db
      .query("bills")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", markerKey))
      .unique();
    if (existingMarker !== null) {
      return {
        businessDate,
        patientsCreated: 0,
        billsCreated: 0,
        ordersCreated: 0,
        skipped: true,
      };
    }

    const receptionUser =
      (await ctx.db
        .query("users")
        .withIndex("by_username", (q) => q.eq("username", "reception"))
        .unique()) ??
      (await ctx.db
        .query("users")
        .withIndex("by_role", (q) => q.eq("role", "admin"))
        .first());
    const labUser =
      (await ctx.db
        .query("users")
        .withIndex("by_username", (q) => q.eq("username", "lab"))
        .unique()) ?? receptionUser;
    const doctorUser =
      (await ctx.db
        .query("users")
        .withIndex("by_username", (q) => q.eq("username", "doctor"))
        .unique()) ?? receptionUser;

    if (!receptionUser || !labUser || !doctorUser) {
      throw new ConvexError(
        "Seed staff users first with npx convex run seed:seedInitialUsers."
      );
    }

    const getSvc = async (code: string) => {
      const svc = await ctx.db
        .query("services")
        .withIndex("by_code", (q) => q.eq("code", code))
        .unique();
      if (!svc) {
        throw new ConvexError(
          `Service ${code} missing. Run seed:seedCatalog first.`
        );
      }
      return svc;
    };

    const [opdGen, cbc, rbs, usgAbd] = await Promise.all([
      getSvc("OPD-GEN"),
      getSvc("CBC"),
      getSvc("RBS"),
      getSvc("USG-ABD"),
    ]);

    const now = Date.now();
    let patientsCreated = 0;

    const ensurePatient = async (spec: {
      key: string;
      fullName: string;
      mobile: string;
      ageYears: number;
      gender: "male" | "female" | "other";
    }) => {
      const existing = await ctx.db
        .query("patients")
        .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", spec.key))
        .unique();
      if (existing) return existing;

      const seq = await nextSequence(ctx, `UHID:${year}`);
      const uhid = formatUhid(year, seq);
      const id = await ctx.db.insert("patients", {
        uhid,
        fullName: spec.fullName,
        mobile: spec.mobile,
        ageYears: spec.ageYears,
        gender: spec.gender,
        category: "GENERAL",
        referredBy: "SELF",
        state: "ASSAM",
        duesPaise: 0,
        searchText: `${uhid} ${spec.fullName} ${spec.mobile}`.toLowerCase(),
        isActive: true,
        registeredDate: businessDate,
        version: 1,
        idempotencyKey: spec.key,
        createdBy: receptionUser._id,
        createdAt: now,
        updatedAt: now,
      });
      patientsCreated += 1;
      return (await ctx.db.get("patients", id))!;
    };

    // Run sequentially so nextSequence allocates distinct UHIDs in order.
    const p1 = await ensurePatient({
      key: `demo-${businessDate}-p1`,
      fullName: "Arun Sharma",
      mobile: "9864099001",
      ageYears: 45,
      gender: "male",
    });
    const p2 = await ensurePatient({
      key: `demo-${businessDate}-p2`,
      fullName: "Meera Sharma",
      mobile: "9864099001",
      ageYears: 41,
      gender: "female",
    });
    const p3 = await ensurePatient({
      key: `demo-${businessDate}-p3`,
      fullName: "Bikash Das",
      mobile: "9864099002",
      ageYears: 34,
      gender: "male",
    });
    const p4 = await ensurePatient({
      key: `demo-${businessDate}-p4`,
      fullName: "Kavita Roy",
      mobile: "9864099003",
      ageYears: 52,
      gender: "female",
    });

    const ageLabelOf = (p: { ageYears: number; gender: string }) =>
      `${p.ageYears}Y`;

    let billsCreated = 0;
    let ordersCreated = 0;

    const createBillWithOrders = async (spec: {
      key: string;
      patient: typeof p1;
      services: Array<typeof cbc>;
      paidPaise: number;
      paymentMode: "cash" | "upi" | "card" | "bank";
      orderStatus?:
        | "pending_sample"
        | "sample_collected"
        | "draft_entered"
        | "signed_off";
      offsetMs: number;
    }) => {
      const billSeq = await nextSequence(ctx, `BILL:${dateKey}`);
      const billNo = formatBillNo(dateKey, billSeq);
      const reportable = spec.services.filter((s) => s.requiresReport);
      const labNo =
        reportable.length > 0
          ? formatLabNo(dateKey, await nextSequence(ctx, `LAB:${dateKey}`))
          : undefined;

      const grossPaise = spec.services.reduce((s, svc) => s + svc.pricePaise, 0);
      const duePaise = Math.max(0, grossPaise - spec.paidPaise);
      const createdAt = now - spec.offsetMs;

      const billId = await ctx.db.insert("bills", {
        billNo,
        labNo,
        patientId: spec.patient._id,
        patientSnapshot: {
          uhid: spec.patient.uhid,
          fullName: spec.patient.fullName,
          mobile: spec.patient.mobile,
          ageLabel: ageLabelOf(spec.patient),
          gender: spec.patient.gender,
        },
        businessDate,
        items: spec.services.map((svc) => ({
          kind: "service" as const,
          refId: svc._id,
          code: svc.code,
          name: svc.name,
          department: svc.department,
          quantity: 1,
          unitPricePaise: svc.pricePaise,
          lineGrossPaise: svc.pricePaise,
          lineDiscountPaise: 0,
          lineNetPaise: svc.pricePaise,
          requiresReport: svc.requiresReport,
        })),
        grossPaise,
        discountPaise: 0,
        hasDiscount: false,
        netPaise: grossPaise,
        receivedPaise: spec.paidPaise,
        duePaise,
        paymentMode: spec.paymentMode,
        hideDiscountOnPrint: false,
        packagePrintMode: "summary",
        status: duePaise > 0 ? "partial" : "paid",
        version: 1,
        idempotencyKey: spec.key,
        createdBy: receptionUser._id,
        createdByName: receptionUser.name,
        createdAt,
        updatedAt: createdAt,
      });
      billsCreated += 1;

      if (duePaise > 0) {
        const freshPatient = await ctx.db.get("patients", spec.patient._id);
        await ctx.db.patch("patients", spec.patient._id, {
          duesPaise: (freshPatient?.duesPaise ?? 0) + duePaise,
          updatedAt: createdAt,
        });
      }

      await applyDailyCounterDelta(ctx, {
        businessDate,
        billCountDelta: 1,
        cancelledCountDelta: 0,
        grossPaiseDelta: grossPaise,
        discountPaiseDelta: 0,
        netPaiseDelta: grossPaise,
        collectedPaiseDelta: spec.paidPaise,
        duePaiseDelta: duePaise,
        cancelledPaiseDelta: 0,
        paymentMode: spec.paymentMode,
        paymentModePaiseDelta: spec.paidPaise,
      });

      const createdOrders: Array<{ _id: Id<"orders">; code: string }> = [];
      if (labNo) {
        for (const svc of reportable) {
          const st = spec.orderStatus ?? "pending_sample";
          const isCollected =
            st === "sample_collected" ||
            st === "draft_entered" ||
            st === "signed_off";
          const isSigned = st === "signed_off";
          const ordId = await ctx.db.insert("orders", {
            billId,
            billNo,
            labNo,
            patientId: spec.patient._id,
            patientSnapshot: {
              uhid: spec.patient.uhid,
              fullName: spec.patient.fullName,
              ageLabel: ageLabelOf(spec.patient),
              gender: spec.patient.gender,
              mobile: spec.patient.mobile,
              referredBy: "SELF",
            },
            serviceId: svc._id,
            serviceCode: svc.code,
            serviceName: svc.name,
            department: svc.department,
            sampleType: svc.sampleType,
            businessDate,
            status: st,
            sampleCollectedAt: isCollected ? createdAt + 120_000 : undefined,
            sampleCollectedBy: isCollected ? labUser._id : undefined,
            sampleCollectedByName: isCollected ? labUser.name : undefined,
            signedOffAt: isSigned ? createdAt + 600_000 : undefined,
            signedOffBy: isSigned ? doctorUser._id : undefined,
            signedOffByName: isSigned ? doctorUser.name : undefined,
            version: 1,
            createdAt,
            updatedAt: createdAt,
          });
          ordersCreated += 1;
          createdOrders.push({ _id: ordId, code: svc.code });
        }
      }

      return createdOrders;
    };

    // 1. OPD-only completed visit
    await createBillWithOrders({
      key: markerKey,
      patient: p1,
      services: [opdGen],
      paidPaise: opdGen.pricePaise,
      paymentMode: "cash",
      offsetMs: 3600_000 * 3,
    });

    // 2. Waiting for sample collection (CBC + RBS)
    await createBillWithOrders({
      key: `demo-${businessDate}-b2`,
      patient: p2,
      services: [cbc, rbs],
      paidPaise: cbc.pricePaise + rbs.pricePaise,
      paymentMode: "upi",
      orderStatus: "pending_sample",
      offsetMs: 3600_000 * 2,
    });

    // 3. Collected / ready to enter results (CBC + USG-ABD)
    await createBillWithOrders({
      key: `demo-${businessDate}-b3`,
      patient: p3,
      services: [cbc, usgAbd],
      paidPaise: cbc.pricePaise + usgAbd.pricePaise,
      paymentMode: "card",
      orderStatus: "sample_collected",
      offsetMs: 3600_000,
    });

    // 4. Draft entered — awaiting doctor sign-off (RBS)
    const draftOrders = await createBillWithOrders({
      key: `demo-${businessDate}-b4`,
      patient: p4,
      services: [rbs],
      paidPaise: rbs.pricePaise,
      paymentMode: "cash",
      orderStatus: "draft_entered",
      offsetMs: 1800_000,
    });
    if (draftOrders[0]) {
      await ctx.db.insert("reportVersions", {
        orderId: draftOrders[0]._id,
        versionNumber: 1,
        status: "draft",
        isAmendment: false,
        templateCode: "TPL-RBS",
        contentHtml: `<table><thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead><tbody><tr><td>Glucose — Random</td><td>184</td><td>mg/dL</td><td>70 – 140</td></tr></tbody></table>`,
        enteredBy: labUser._id,
        enteredByName: labUser.name,
        enteredAt: now - 1200_000,
      });
    }

    // 5. Signed off + partial due ₹250 (CBC)
    const signedOrders = await createBillWithOrders({
      key: `demo-${businessDate}-b5`,
      patient: p1,
      services: [cbc],
      paidPaise: Math.max(0, cbc.pricePaise - 25000),
      paymentMode: "upi",
      orderStatus: "signed_off",
      offsetMs: 600_000,
    });
    if (signedOrders[0]) {
      await ctx.db.insert("reportVersions", {
        orderId: signedOrders[0]._id,
        versionNumber: 1,
        status: "signed_off",
        isAmendment: false,
        templateCode: "TPL-CBC",
        contentHtml: `<table><thead><tr><th>Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference Interval</th></tr></thead><tbody><tr><td>Hemoglobin (Hb)</td><td>13.8</td><td>g/dL</td><td>M: 13.0 – 17.0 | F: 12.0 – 15.0</td></tr><tr><td>Total Leukocyte Count (TLC / WBC)</td><td>7,400</td><td>/µL</td><td>4,000 – 11,000</td></tr><tr><td>Platelet Count</td><td>2,45,000</td><td>/µL</td><td>1,50,000 – 4,10,000</td></tr></tbody></table>`,
        enteredBy: labUser._id,
        enteredByName: labUser.name,
        enteredAt: now - 480_000,
        signedOffBy: doctorUser._id,
        signedOffByName: doctorUser.name,
        signedOffQualification: doctorUser.qualification ?? "MD Pathology",
        signedOffRegistrationNo: doctorUser.registrationNo ?? "AMC-2019-04821",
        signedOffAt: now - 300_000,
      });
    }

    return {
      businessDate,
      patientsCreated,
      billsCreated,
      ordersCreated,
      skipped: false,
    };
  },
});

/**
 * CLI-only repair utility for local dev databases seeded before the sequential
 * `ensurePatient` fix: assigns unique UHIDs to any duplicate patient rows and
 * refreshes their `searchText` plus `patientSnapshot.uhid` on linked bills/orders.
 */
export const repairDemoDuplicateUhids = internalMutation({
  args: {},
  returns: v.object({
    patientsUpdated: v.number(),
    billsUpdated: v.number(),
    ordersUpdated: v.number(),
  }),
  handler: async (ctx) => {
    const patients = await ctx.db.query("patients").order("asc").take(200);
    const seen = new Set<string>();
    let patientsUpdated = 0;
    let billsUpdated = 0;
    let ordersUpdated = 0;

    for (const p of patients) {
      if (!seen.has(p.uhid)) {
        seen.add(p.uhid);
        continue;
      }
      const year = Number(p.registeredDate.slice(0, 4)) || getIstYear();
      let newUhid = formatUhid(year, await nextSequence(ctx, `UHID:${year}`));
      while (seen.has(newUhid)) {
        newUhid = formatUhid(year, await nextSequence(ctx, `UHID:${year}`));
      }
      seen.add(newUhid);

      await ctx.db.patch("patients", p._id, {
        uhid: newUhid,
        searchText: `${newUhid} ${p.fullName} ${p.mobile}`.toLowerCase(),
        updatedAt: Date.now(),
      });
      patientsUpdated += 1;

      const pBills = await ctx.db
        .query("bills")
        .withIndex("by_patient_createdAt", (q) => q.eq("patientId", p._id))
        .take(50);
      for (const b of pBills) {
        await ctx.db.patch("bills", b._id, {
          patientSnapshot: { ...b.patientSnapshot, uhid: newUhid },
        });
        billsUpdated += 1;
      }

      const pOrders = await ctx.db
        .query("orders")
        .withIndex("by_patient_createdAt", (q) => q.eq("patientId", p._id))
        .take(100);
      for (const o of pOrders) {
        await ctx.db.patch("orders", o._id, {
          patientSnapshot: { ...o.patientSnapshot, uhid: newUhid },
        });
        ordersUpdated += 1;
      }
    }

    return { patientsUpdated, billsUpdated, ordersUpdated };
  },
});
