-- CareConnect health-care schema (synthetic training system). Money columns are integer cents.
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE permissions (code TEXT PRIMARY KEY, description TEXT NOT NULL);
CREATE TABLE roles (name TEXT PRIMARY KEY, description TEXT NOT NULL);
CREATE TABLE role_permissions (
  role TEXT NOT NULL REFERENCES roles(name), permission TEXT NOT NULL REFERENCES permissions(code),
  PRIMARY KEY (role, permission));

CREATE TABLE providers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, specialty TEXT NOT NULL,
  npi TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)));

CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, full_name TEXT NOT NULL,
  role TEXT NOT NULL REFERENCES roles(name), salt TEXT NOT NULL, hash TEXT NOT NULL,
  iterations INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  failed_count INTEGER NOT NULL DEFAULT 0, locked_until TEXT, must_change INTEGER NOT NULL DEFAULT 0,
  provider_id INTEGER REFERENCES providers(id), created_at TEXT NOT NULL);

CREATE TABLE sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, last_seen TEXT NOT NULL, expires_at TEXT NOT NULL);

CREATE TABLE patients (
  id INTEGER PRIMARY KEY AUTOINCREMENT, mrn TEXT NOT NULL UNIQUE, first_name TEXT NOT NULL, last_name TEXT NOT NULL,
  dob TEXT NOT NULL, sex TEXT NOT NULL CHECK (sex IN ('F','M','X')), phone TEXT, email TEXT, address TEXT, city TEXT,
  state TEXT, zip TEXT, status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','deceased')),
  version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX ix_patients_name ON patients(last_name, first_name);
CREATE INDEX ix_patients_dob ON patients(dob);

CREATE TABLE allergies (
  id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id INTEGER NOT NULL REFERENCES patients(id),
  substance TEXT NOT NULL, allergy_class TEXT, reaction TEXT, severity TEXT NOT NULL CHECK (severity IN ('mild','moderate','severe')),
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE INDEX ix_allergies_patient ON allergies(patient_id);

CREATE TABLE insurance_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, payer TEXT NOT NULL,
  copay_cents INTEGER NOT NULL CHECK (copay_cents >= 0), coinsurance_pct INTEGER NOT NULL CHECK (coinsurance_pct BETWEEN 0 AND 100),
  deductible_cents INTEGER NOT NULL CHECK (deductible_cents >= 0), active INTEGER NOT NULL DEFAULT 1);

CREATE TABLE patient_coverage (
  id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id INTEGER NOT NULL REFERENCES patients(id),
  plan_id INTEGER NOT NULL REFERENCES insurance_plans(id), member_id TEXT NOT NULL,
  effective_date TEXT NOT NULL, termination_date TEXT, active INTEGER NOT NULL DEFAULT 1);
CREATE INDEX ix_coverage_patient ON patient_coverage(patient_id);

CREATE TABLE appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id INTEGER NOT NULL REFERENCES patients(id),
  provider_id INTEGER NOT NULL REFERENCES providers(id), start_at TEXT NOT NULL, duration_min INTEGER NOT NULL CHECK (duration_min BETWEEN 5 AND 240),
  type TEXT NOT NULL CHECK (type IN ('new-patient','follow-up','procedure','telehealth')),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','checked_in','completed','cancelled','no_show')),
  reason TEXT, cancel_reason TEXT, reminder_sent INTEGER NOT NULL DEFAULT 0, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL);
CREATE INDEX ix_appt_provider ON appointments(provider_id, start_at);
CREATE INDEX ix_appt_patient ON appointments(patient_id, start_at);

CREATE TABLE icd_codes (code TEXT PRIMARY KEY, description TEXT NOT NULL);
CREATE TABLE cpt_codes (code TEXT PRIMARY KEY, description TEXT NOT NULL, fee_cents INTEGER NOT NULL CHECK (fee_cents >= 0));

CREATE TABLE encounters (
  id INTEGER PRIMARY KEY AUTOINCREMENT, appointment_id INTEGER REFERENCES appointments(id), patient_id INTEGER NOT NULL REFERENCES patients(id),
  provider_id INTEGER NOT NULL REFERENCES providers(id), started_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','signed')),
  subjective TEXT, objective TEXT, assessment TEXT, plan TEXT, signed_at TEXT, signed_by INTEGER REFERENCES users(id),
  invoice_id INTEGER, version INTEGER NOT NULL DEFAULT 1);
CREATE INDEX ix_enc_patient ON encounters(patient_id);

CREATE TABLE diagnoses (
  id INTEGER PRIMARY KEY AUTOINCREMENT, encounter_id INTEGER NOT NULL REFERENCES encounters(id),
  icd_code TEXT NOT NULL REFERENCES icd_codes(code), UNIQUE (encounter_id, icd_code));
CREATE TABLE encounter_procedures (
  id INTEGER PRIMARY KEY AUTOINCREMENT, encounter_id INTEGER NOT NULL REFERENCES encounters(id),
  cpt_code TEXT NOT NULL REFERENCES cpt_codes(code), units INTEGER NOT NULL CHECK (units BETWEEN 1 AND 20),
  fee_cents INTEGER NOT NULL CHECK (fee_cents >= 0));

CREATE TABLE medications (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, drug_class TEXT NOT NULL,
  allergy_class TEXT, controlled INTEGER NOT NULL DEFAULT 0, max_daily_mg INTEGER);
CREATE TABLE drug_interactions (
  med_a INTEGER NOT NULL REFERENCES medications(id), med_b INTEGER NOT NULL REFERENCES medications(id),
  severity TEXT NOT NULL CHECK (severity IN ('moderate','major','contraindicated')), note TEXT NOT NULL,
  PRIMARY KEY (med_a, med_b), CHECK (med_a < med_b));
CREATE TABLE prescriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id INTEGER NOT NULL REFERENCES patients(id),
  encounter_id INTEGER REFERENCES encounters(id), medication_id INTEGER NOT NULL REFERENCES medications(id),
  dose_mg INTEGER NOT NULL CHECK (dose_mg > 0), per_day INTEGER NOT NULL CHECK (per_day BETWEEN 1 AND 6),
  days_supply INTEGER NOT NULL CHECK (days_supply BETWEEN 1 AND 365), refills INTEGER NOT NULL CHECK (refills BETWEEN 0 AND 12),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','discontinued','completed')),
  override_reason TEXT, prescribed_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
CREATE INDEX ix_rx_patient ON prescriptions(patient_id);

CREATE TABLE lab_tests (
  code TEXT PRIMARY KEY, name TEXT NOT NULL, unit TEXT NOT NULL, low REAL NOT NULL, high REAL NOT NULL,
  crit_low REAL NOT NULL, crit_high REAL NOT NULL);
CREATE TABLE lab_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id INTEGER NOT NULL REFERENCES patients(id),
  encounter_id INTEGER REFERENCES encounters(id), test_code TEXT NOT NULL REFERENCES lab_tests(code),
  status TEXT NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered','resulted','reviewed','cancelled')),
  ordered_by INTEGER NOT NULL REFERENCES users(id), ordered_at TEXT NOT NULL);
CREATE INDEX ix_lab_patient ON lab_orders(patient_id);
CREATE TABLE lab_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL UNIQUE REFERENCES lab_orders(id),
  value REAL NOT NULL, flag TEXT NOT NULL CHECK (flag IN ('normal','low','high','critical-low','critical-high')),
  resulted_by INTEGER NOT NULL REFERENCES users(id), resulted_at TEXT NOT NULL,
  reviewed_by INTEGER REFERENCES users(id), reviewed_at TEXT, review_note TEXT);

CREATE TABLE invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT, number TEXT NOT NULL UNIQUE, patient_id INTEGER NOT NULL REFERENCES patients(id),
  encounter_id INTEGER REFERENCES encounters(id), total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
  insurance_cents INTEGER NOT NULL DEFAULT 0 CHECK (insurance_cents >= 0),
  adjustment_cents INTEGER NOT NULL DEFAULT 0 CHECK (adjustment_cents >= 0),
  paid_cents INTEGER NOT NULL DEFAULT 0 CHECK (paid_cents >= 0),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','paid','overdue','void')),
  issued_date TEXT NOT NULL, due_date TEXT NOT NULL, created_at TEXT NOT NULL,
  CHECK (insurance_cents + adjustment_cents <= total_cents));
CREATE INDEX ix_inv_patient ON invoices(patient_id);
CREATE TABLE invoice_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  cpt_code TEXT NOT NULL REFERENCES cpt_codes(code), description TEXT NOT NULL, units INTEGER NOT NULL, amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0));

CREATE TABLE insurance_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT, claim_number TEXT NOT NULL UNIQUE, invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  patient_id INTEGER NOT NULL REFERENCES patients(id), plan_id INTEGER NOT NULL REFERENCES insurance_plans(id),
  billed_cents INTEGER NOT NULL CHECK (billed_cents > 0), allowed_cents INTEGER, paid_cents INTEGER, patient_resp_cents INTEGER,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','paid','denied','appealed','written_off')),
  denial_reason TEXT, submitted_at TEXT NOT NULL, adjudicated_at TEXT);
CREATE INDEX ix_claim_invoice ON insurance_claims(invoice_id);

CREATE TABLE payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  kind TEXT NOT NULL CHECK (kind IN ('payment','refund')), amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  method TEXT NOT NULL CHECK (method IN ('cash','card','check','insurance')), reference TEXT,
  status TEXT NOT NULL CHECK (status IN ('posted','pending_approval','rejected')),
  created_by INTEGER NOT NULL REFERENCES users(id), approved_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL);
CREATE INDEX ix_pay_invoice ON payments(invoice_id);

CREATE TABLE documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id INTEGER NOT NULL REFERENCES patients(id), name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('consent','referral','lab-report','correspondence','other')),
  content TEXT NOT NULL, size_bytes INTEGER NOT NULL, created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE letter_templates (code TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL);

CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT, patient_id INTEGER REFERENCES patients(id),
  assigned_to INTEGER NOT NULL REFERENCES users(id), due_date TEXT, priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')), created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, completed_at TEXT);
CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL,
  message TEXT NOT NULL, is_read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, description TEXT);
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, username TEXT NOT NULL, action TEXT NOT NULL,
  entity TEXT NOT NULL, entity_id TEXT, outcome TEXT NOT NULL CHECK (outcome IN ('success','denied','failure')), detail TEXT);
CREATE INDEX ix_audit_at ON audit_log(at);
CREATE TABLE job_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, job TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('running','success','failed')), processed INTEGER NOT NULL DEFAULT 0, message TEXT, run_by TEXT);
CREATE TABLE error_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, source TEXT NOT NULL, message TEXT NOT NULL);
