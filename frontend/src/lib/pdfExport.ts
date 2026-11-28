import { jsPDF } from "jspdf";
import { PatientBrief } from "./types";

export function exportClinicalBriefPdf(
  brief: PatientBrief,
  patientName: string,
  patientCode: string
): void {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxLineWidth = pageWidth - margin * 2;
  let y = 48;

  const ensureSpace = (needed = 24) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 48;
    }
  };

  const addHeading = (text: string) => {
    ensureSpace(28);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 41, 66); // Navy
    doc.text(text.toUpperCase(), margin, y);
    y += 6;
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
  };

  const addParagraph = (text: string) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    const lines = doc.splitTextToSize(text || "Not provided", maxLineWidth) as string[];
    lines.forEach((line) => {
      ensureSpace(15);
      doc.text(line, margin, y);
      y += 14;
    });
    y += 4;
  };

  const addBullets = (items: string[]) => {
    const safeItems = items.length > 0 ? items : ["Not provided"];
    safeItems.forEach((item) => addParagraph(`• ${item}`));
  };

  // Header Banner
  doc.setFillColor(15, 41, 66);
  doc.rect(0, 0, pageWidth, 82, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text("MedIntake — Pre-Visit Clinical Brief", margin, 34);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(
    `Patient: ${patientName} (${patientCode})  |  Status: ${brief.status.toUpperCase()}  |  Version ${brief.version}`,
    margin,
    54
  );
  doc.text(
    `Generated: ${new Date(brief.generatedAt).toLocaleString()}  |  Label: ${brief.structuredContent.label}`,
    margin,
    69
  );
  y = 104;

  const sc = brief.structuredContent;

  addHeading("1. Patient Information");
  addParagraph(
    `Name: ${sc.patientInformation.fullName} | Code: ${sc.patientInformation.patientCode} | DOB: ${sc.patientInformation.dateOfBirth} | Gender: ${sc.patientInformation.gender}`
  );
  addParagraph(`Contact: ${sc.patientInformation.contact} (${sc.patientInformation.sourceNote})`);

  addHeading("2. Appointment Information");
  addParagraph(
    `Department: ${sc.appointmentInformation.department} | Assigned Doctor: ${sc.appointmentInformation.assignedDoctor} | Date: ${new Date(sc.appointmentInformation.appointmentDate).toLocaleString()}`
  );

  addHeading("3. Chief Complaint");
  addParagraph(sc.chiefComplaint);

  addHeading("4. Presenting Symptoms");
  addBullets(sc.presentingSymptoms);

  addHeading("5. Symptom Onset & Duration");
  addParagraph(sc.symptomOnsetAndDuration);

  addHeading("6. Symptom Severity (Patient-Reported)");
  addParagraph(sc.symptomSeverityAsReported);

  addHeading("7. Relevant Medical History");
  addBullets(sc.relevantMedicalHistory);

  addHeading("8. Current Medications");
  addBullets(sc.currentMedications);

  addHeading("9. Known Allergies & Reactions");
  addBullets(sc.knownAllergiesAndReactions);

  addHeading("10. Previous Surgeries");
  addBullets(sc.previousSurgeries);

  addHeading("11. Missing or Inconsistent Information");
  addBullets(sc.missingOrInconsistentInformation);

  addHeading("12. Configured Clinical Warning Flags");
  addBullets(sc.configuredClinicalWarningFlags);

  addHeading("13. Patient Consultation Goals & Questions");
  addBullets(sc.consultationGoalsAndQuestions);

  if (brief.clinicianNotes?.trim()) {
    addHeading("Clinician Verification Notes");
    addParagraph(brief.clinicianNotes);
  }

  ensureSpace(44);
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, maxLineWidth, 38, "F");
  doc.setFont("helvetica", "italic");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const discLines = doc.splitTextToSize(sc.clinicalDisclaimer, maxLineWidth - 16) as string[];
  let dy = y + 14;
  discLines.forEach((line) => {
    doc.text(line, margin + 8, dy);
    dy += 11;
  });

  doc.save(`MedIntake-Brief-${patientCode}-v${brief.version}.pdf`);
}
