'use strict';
// Static reference data for the demo: roles, lookups, formulary, lab reference ranges, letter templates.
// Every name, identifier and code here is synthetic. ICD-10 and CPT entries are illustrative, not licensed code sets.
module.exports = {
  icd: [
    ['I10', 'Essential (primary) hypertension'], ['E11.9', 'Type 2 diabetes mellitus without complications'],
    ['J06.9', 'Acute upper respiratory infection, unspecified'], ['J45.909', 'Unspecified asthma, uncomplicated'],
    ['M54.5', 'Low back pain'], ['E78.5', 'Hyperlipidemia, unspecified'], ['F32.9', 'Major depressive disorder, unspecified'],
    ['N39.0', 'Urinary tract infection, site not specified'], ['K21.9', 'Gastro-esophageal reflux disease without esophagitis'],
    ['Z00.00', 'General adult medical exam without abnormal findings'], ['D50.9', 'Iron deficiency anemia, unspecified']
  ],
  cpt: [
    ['99213', 'Office visit, established patient, low complexity', 12500], ['99214', 'Office visit, established patient, moderate complexity', 18500],
    ['99203', 'Office visit, new patient, low complexity', 16500], ['99204', 'Office visit, new patient, moderate complexity', 25000],
    ['36415', 'Venipuncture', 2200], ['80053', 'Comprehensive metabolic panel', 4800], ['85025', 'Complete blood count with differential', 3200],
    ['93000', 'Electrocardiogram, complete', 6500], ['96372', 'Therapeutic injection, subcutaneous or intramuscular', 3900],
    ['99395', 'Preventive visit, established patient 18-39', 14800]
  ],
  medications: [
    // name, class, allergy class, controlled, max daily mg
    ['Lisinopril', 'ACE inhibitor', 'ACE inhibitor', 0, 80],
    ['Amlodipine', 'Calcium channel blocker', null, 0, 10],
    ['Metformin', 'Biguanide', null, 0, 2550],
    ['Atorvastatin', 'Statin', null, 0, 80],
    ['Amoxicillin', 'Penicillin antibiotic', 'Penicillin', 0, 3000],
    ['Sertraline', 'SSRI', null, 0, 200],
    ['Ibuprofen', 'NSAID', 'NSAID', 0, 3200],
    ['Warfarin', 'Anticoagulant', null, 0, 15],
    ['Tramadol', 'Opioid analgesic', null, 1, 400],
    ['Omeprazole', 'Proton pump inhibitor', null, 0, 40]
  ],
  // pairs are given by medication name; stored with the lower id first
  interactions: [
    ['Warfarin', 'Ibuprofen', 'major', 'NSAIDs raise bleeding risk with anticoagulants'],
    ['Sertraline', 'Tramadol', 'major', 'Serotonin syndrome risk'],
    ['Lisinopril', 'Ibuprofen', 'moderate', 'NSAIDs can blunt ACE inhibitor effect and affect kidney function'],
    ['Warfarin', 'Amoxicillin', 'moderate', 'Antibiotics may raise INR'],
    ['Omeprazole', 'Warfarin', 'moderate', 'May alter warfarin metabolism'],
    ['Sertraline', 'Warfarin', 'major', 'SSRIs increase bleeding risk with warfarin']
  ],
  labs: [
    // code, name, unit, low, high, critical low, critical high
    ['GLU', 'Glucose, fasting', 'mg/dL', 70, 99, 40, 400],
    ['HBA1C', 'Hemoglobin A1c', '%', 4.0, 5.6, 2.0, 14.0],
    ['K', 'Potassium', 'mmol/L', 3.5, 5.0, 2.8, 6.2],
    ['CREA', 'Creatinine', 'mg/dL', 0.6, 1.3, 0.2, 10.0],
    ['INR', 'INR (coagulation)', 'ratio', 0.8, 1.2, 0.5, 5.0],
    ['HGB', 'Hemoglobin', 'g/dL', 12.0, 16.0, 6.5, 20.0],
    ['LDL', 'LDL cholesterol', 'mg/dL', 0, 100, 0, 300]
  ],
  settings: [
    ['clinic.name', 'CareConnect Demo Family Clinic', 'Name printed on letters and reports'],
    ['clinic.timezone', 'UTC', 'Scheduling time zone (informational)'],
    ['invoice.prefix', 'INV-', 'Prefix for invoice numbers'],
    ['refund.threshold.cents', '50000', 'Refunds at or above this amount need a second user'],
    ['appointment.hours', '07:00-19:00', 'Bookable hours']
  ],
  letters: [
    ['APPT-REMIND', 'Appointment reminder', 'Dear {{patient}}, this is a reminder of your appointment on {{date}} with {{provider}}.'],
    ['LAB-RESULT', 'Lab result notice', 'Dear {{patient}}, your recent laboratory results are available. Please contact the clinic to discuss them.'],
    ['BILL-DUE', 'Balance due notice', 'Dear {{patient}}, invoice {{invoice}} has a balance of {{amount}} due by {{date}}.']
  ],
  plans: [
    // name, payer, copay cents, coinsurance pct, deductible cents
    ['Blue Harbor PPO', 'Harbor Health Assurance', 2500, 20, 150000],
    ['Summit HMO Gold', 'Summit Care Partners', 2000, 10, 100000],
    ['Prairie Basic', 'Prairie Mutual Health', 3500, 30, 300000]
  ],
  providers: [
    ['Dr. Alice Rennick', 'Internal medicine', '1000000001'],
    ['Dr. Omar Velasquez', 'Family medicine', '1000000002'],
    ['Dr. Priya Nandakumar', 'Cardiology', '1000000003'],
    ['Dr. Tomas Lindqvist', 'Endocrinology', '1000000004']
  ],
  roles: null // built from security.ROLE_GRANTS at seed time
};
