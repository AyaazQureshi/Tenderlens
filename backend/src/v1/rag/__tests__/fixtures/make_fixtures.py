"""
Regenerates the PDF fixtures used by the RAG tests.

    pip install reportlab pypdf
    python make_fixtures.py

Outputs (next to this script):
  sample-tender.pdf   6-page text PDF with known facts on known pages
  image-only.pdf      1 page containing only a drawn raster image (no text layer)
  encrypted.pdf       sample-tender.pdf protected with a user password
"""
import io
import os

from pypdf import PdfReader, PdfWriter
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from reportlab.pdfgen import canvas

HERE = os.path.dirname(os.path.abspath(__file__))

# DejaVu has the rupee sign; the built-in Helvetica does not.
pdfmetrics.registerFont(TTFont("DejaVu", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
pdfmetrics.registerFont(TTFont("DejaVu-Bold", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"))

styles = getSampleStyleSheet()
body = ParagraphStyle("body", parent=styles["BodyText"], fontName="DejaVu", fontSize=10.5, leading=15)
h1 = ParagraphStyle("h1", parent=styles["Heading1"], fontName="DejaVu-Bold", fontSize=16, leading=20)
title = ParagraphStyle("title", parent=h1, fontSize=20, leading=26)


def P(text, style=body):
    return Paragraph(text, style)


def build_sample(path):
    doc = SimpleDocTemplate(path, pagesize=A4, leftMargin=2 * cm, rightMargin=2 * cm, topMargin=2 * cm, bottomMargin=2 * cm)
    s = []

    # ── Page 1: cover + key dates
    s += [
        P("Notice Inviting Tender (NIT)", title),
        P("NIT No. MCD/ELEC/2026/041 — Supply and Installation of Solar Street Lights", body),
        Spacer(1, 12),
        P("Issued by the Municipal Electrical Department. Sealed bids are invited from eligible vendors "
          "for the supply, installation, testing and commissioning of 1,200 solar street lights.", body),
        Spacer(1, 12),
        P("Key Dates", h1),
    ]
    t = Table(
        [
            ["Event", "Date and time"],
            ["Pre-bid meeting", "2 November 2026, 11:00 AM"],
            ["Last date for bid submission", "15 November 2026, 3:00 PM"],
            ["Technical bid opening", "16 November 2026, 11:30 AM"],
        ],
        colWidths=[7 * cm, 8 * cm],
    )
    t.setStyle(TableStyle([("FONTNAME", (0, 0), (-1, -1), "DejaVu"), ("GRID", (0, 0), (-1, -1), 0.5, "#888888")]))
    s += [t, PageBreak()]

    # ── Page 2: eligibility
    s += [
        P("Section 2: Eligibility Criteria", h1),
        P("2.1 The bidder must be a registered company or partnership firm with a valid GST registration.", body),
        P("2.2 The bidder must have an average annual turnover of at least ₹5 crore during each of the last three "
          "financial years (FY 2022-23, FY 2023-24 and FY 2024-25).", body),
        P("2.3 The bidder must have successfully completed at least three similar works in the last five years, "
          "each with a value of not less than 40% of the estimated tender cost.", body),
        P("2.4 The bidder must hold a valid ISO 9001:2015 certificate for the offered scope of work.", body),
        P("2.5 Bidders blacklisted or debarred by any government agency are not eligible to participate.", body),
        PageBreak(),
    ]

    # ── Page 3: EMD + performance security
    s += [
        P("Section 3: Earnest Money Deposit (EMD)", h1),
        P("3.1 The bidder shall furnish an Earnest Money Deposit (EMD) of ₹2,50,000 (Rupees Two Lakh Fifty Thousand "
          "only) along with the bid, in the form of a Demand Draft, Bank Guarantee or online payment.", body),
        P("3.2 Micro and Small Enterprises registered with Udyam are exempted from paying EMD on submission of a "
          "valid Udyam registration certificate.", body),
        P("3.3 The EMD of unsuccessful bidders will be refunded within 60 days of the award of contract. "
          "The EMD shall be forfeited if the bidder withdraws the bid during the validity period.", body),
        Spacer(1, 10),
        P("3.4 The successful bidder shall submit a Performance Security of 5% of the contract value within "
          "15 days of the Letter of Award.", body),
        PageBreak(),
    ]

    # ── Page 4: mandatory documents
    s += [
        P("Section 4: Mandatory Documents", h1),
        P("The following documents must be uploaded with the technical bid. Bids with missing documents will be rejected:", body),
        P("(a) Copy of GST registration certificate.", body),
        P("(b) PAN card of the firm.", body),
        P("(c) Audited balance sheets and CA-certified turnover statement for the last three financial years.", body),
        P("(d) Completion certificates for three similar works as per clause 2.3.", body),
        P("(e) Valid ISO 9001:2015 certificate.", body),
        P("(f) Duly signed affidavit declaring that the bidder is not blacklisted.", body),
        P("(g) Proof of EMD payment or Udyam exemption certificate.", body),
        PageBreak(),
    ]

    # ── Page 5: payment terms
    s += [
        P("Section 5: Payment Terms", h1),
        P("5.1 Payment shall be released in three milestones: 70% of the contract value on delivery of the "
          "materials at site and inspection, 20% on successful installation and commissioning, and the balance "
          "10% after twelve months of satisfactory performance against a Bank Guarantee.", body),
        P("5.2 All payments will be made within 30 days of receipt of a correct invoice, after deduction of "
          "applicable taxes at source.", body),
        P("5.3 Liquidated damages at 0.5% of the contract value per week of delay shall be levied, subject to "
          "a maximum of 10% of the contract value.", body),
        PageBreak(),
    ]

    # ── Page 6: general
    s += [
        P("Section 6: General Conditions", h1),
        P("6.1 The Department reserves the right to accept or reject any bid or to cancel the tender process "
          "without assigning any reason.", body),
        P("6.2 Disputes shall be subject to the exclusive jurisdiction of the courts at Mumbai.", body),
    ]
    doc.build(s)


def build_image_only(path):
    """A page that looks like a scan: it only draws shapes, no text operators."""
    c = canvas.Canvas(path, pagesize=A4)
    for i in range(30):
        c.rect(60, 780 - i * 22, 450 - (i % 7) * 20, 10, fill=1)
    c.showPage()
    c.save()


def build_encrypted(src, dst):
    reader = PdfReader(src)
    writer = PdfWriter()
    for page in reader.pages:
        writer.add_page(page)
    writer.encrypt(user_password="secret", owner_password="owner")
    with open(dst, "wb") as f:
        writer.write(f)


if __name__ == "__main__":
    sample = os.path.join(HERE, "sample-tender.pdf")
    build_sample(sample)
    build_image_only(os.path.join(HERE, "image-only.pdf"))
    build_encrypted(sample, os.path.join(HERE, "encrypted.pdf"))
    print("fixtures written to", HERE)
