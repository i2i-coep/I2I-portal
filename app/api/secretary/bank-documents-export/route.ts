import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "phase2-uploads";
const SIGNED_URL_EXPIRY_SECONDS = 60 * 60 * 24 * 14; // 14 days — enough for a review cycle

const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFC9741B" } };

type OtherDoc = { name: string; path: string };

export async function GET() {
  try {
    const authed = await createClient();
    const {
      data: { user },
    } = await authed.auth.getUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    const { data: staff } = await authed.from("staff_profiles").select("role").eq("id", user.id).maybeSingle();
    if (!staff || staff.role !== "secretary") {
      return NextResponse.json({ error: "Only the Secretary can export this data" }, { status: 403 });
    }

    const admin = createAdminClient();

    const { data: raw, error: queryErr } = await admin
      .from("phase2_applications")
      .select(
        `team_id, bills_doc_url, passbook_doc_url, other_documents,
         bank_account_holder, bank_account_number, bank_ifsc, bank_name, bank_branch,
         teams(project_code, project_name, college_name, leader_name, leader_email, leader_phone)`
      )
      .order("created_at", { ascending: true });

    if (queryErr) {
      console.error("Bank & documents export query failed:", queryErr);
      return NextResponse.json({ error: "Could not load team data" }, { status: 500 });
    }

    type Row = {
      project_code: string | null;
      project_name: string;
      college_name: string;
      leader_name: string;
      leader_email: string;
      leader_phone: string;
      bank_account_holder: string | null;
      bank_account_number: string | null;
      bank_ifsc: string | null;
      bank_name: string | null;
      bank_branch: string | null;
      bills_path: string | null;
      passbook_path: string | null;
      other_documents: OtherDoc[];
    };

    const rows: Row[] = (raw ?? []).map((r) => {
      const team = r.teams as unknown as {
        project_code: string | null;
        project_name: string;
        college_name: string;
        leader_name: string;
        leader_email: string;
        leader_phone: string;
      } | null;
      return {
        project_code: team?.project_code ?? null,
        project_name: team?.project_name ?? "—",
        college_name: team?.college_name ?? "—",
        leader_name: team?.leader_name ?? "—",
        leader_email: team?.leader_email ?? "—",
        leader_phone: team?.leader_phone ?? "—",
        bank_account_holder: r.bank_account_holder,
        bank_account_number: r.bank_account_number,
        bank_ifsc: r.bank_ifsc,
        bank_name: r.bank_name,
        bank_branch: r.bank_branch,
        bills_path: r.bills_doc_url,
        passbook_path: r.passbook_doc_url,
        other_documents: Array.isArray(r.other_documents) ? r.other_documents : [],
      };
    });

    rows.sort((a, b) => (a.project_code ?? "").localeCompare(b.project_code ?? ""));

    // ---- Batch-sign every uploaded file path in one call ----
    const paths = new Set<string>();
    for (const row of rows) {
      for (const p of [row.bills_path, row.passbook_path]) if (p) paths.add(p);
      for (const doc of row.other_documents) if (doc?.path) paths.add(doc.path);
    }
    const signedUrlByPath = new Map<string, string>();
    if (paths.size > 0) {
      try {
        const { data: signed, error: signErr } = await admin.storage
          .from(BUCKET)
          .createSignedUrls(Array.from(paths), SIGNED_URL_EXPIRY_SECONDS);
        if (signErr) throw signErr;
        for (const entry of signed ?? []) {
          if (entry.signedUrl && entry.path) signedUrlByPath.set(entry.path, entry.signedUrl);
        }
      } catch (err) {
        console.error("Bank & documents export: batch signed-url generation failed:", err);
      }
    }

    function link(path: string | null): string | { text: string; hyperlink: string } {
      if (!path) return "Not uploaded";
      const url = signedUrlByPath.get(path);
      return url ? { text: "View", hyperlink: url } : "Link unavailable — check Storage manually";
    }

    function otherDocsCell(docs: OtherDoc[]): string | { text: string; hyperlink: string } {
      if (docs.length === 0) return "None";
      if (docs.length === 1) {
        const url = docs[0].path ? signedUrlByPath.get(docs[0].path) : null;
        return url ? { text: docs[0].name, hyperlink: url } : `${docs[0].name}: link unavailable`;
      }
      return docs
        .map((d) => `${d.name}: ${d.path ? (signedUrlByPath.get(d.path) ?? "link unavailable") : "not uploaded"}`)
        .join("\n");
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "I2I Portal";
    workbook.created = new Date();

    const sheet = workbook.addWorksheet("Bank Details & Documents");
    sheet.columns = [
      { header: "Project Code", key: "project_code", width: 16 },
      { header: "Project Name", key: "project_name", width: 32 },
      { header: "College", key: "college_name", width: 28 },
      { header: "Team Leader", key: "leader_name", width: 20 },
      { header: "Leader Email", key: "leader_email", width: 26 },
      { header: "Leader Phone", key: "leader_phone", width: 16 },
      { header: "Bank Account Holder", key: "bank_account_holder", width: 24 },
      { header: "Bank Account Number", key: "bank_account_number", width: 22 },
      { header: "IFSC", key: "bank_ifsc", width: 14 },
      { header: "Bank Name", key: "bank_name", width: 22 },
      { header: "Branch", key: "bank_branch", width: 22 },
      { header: "Passbook Photo", key: "passbook_link", width: 16 },
      { header: "Bills / Quotations", key: "bills_link", width: 16 },
      { header: "Other Documents", key: "other_docs_links", width: 30 },
    ];
    styleHeaderRow(sheet.getRow(1));
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.autoFilter = { from: "A1", to: "N1" };

    for (const r of rows) {
      sheet.addRow({
        project_code: r.project_code ?? "Pending",
        project_name: r.project_name,
        college_name: r.college_name,
        leader_name: r.leader_name,
        leader_email: r.leader_email,
        leader_phone: r.leader_phone,
        bank_account_holder: r.bank_account_holder || "Not provided",
        bank_account_number: r.bank_account_number || "Not provided",
        bank_ifsc: r.bank_ifsc || "Not provided",
        bank_name: r.bank_name || "Not provided",
        bank_branch: r.bank_branch || "Not provided",
        passbook_link: link(r.passbook_path),
        bills_link: link(r.bills_path),
        other_docs_links: otherDocsCell(r.other_documents),
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const filename = `i2i-bank-details-documents-${new Date().toISOString().slice(0, 10)}.xlsx`;

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    console.error("Bank & documents export failed:", err);
    return NextResponse.json({ error: "Export failed unexpectedly. Try again." }, { status: 500 });
  }
}

function styleHeaderRow(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  row.height = 20;
}
