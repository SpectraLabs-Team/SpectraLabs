#!/usr/bin/env python3
"""
SpectraLabs Publication-Grade Unified Master Startup & Engineering Build Plan PDF Generator
De-Congested & Relaxed 13-Page Edition:
- Modern open-table layout: NO heavy vertical grid lines, subtle clean horizontal dividers (#e2e8f0)
- Generous cell padding (4.0pt - 6.0pt) and readable typography (7.2pt text, 9.8pt leading)
- Perfectly balanced chapter pages eliminating white-space voids and congested tables
- Single unified master document merging full business, financial, legal, and engineering specifications.
Outputs directly to repository root and syncs to ~/Downloads.
"""

import os, sys, shutil
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, HRFlowable, Preformatted
)
from reportlab.pdfgen import canvas

PAGE_WIDTH, PAGE_HEIGHT = letter
MARGIN = 36
PRINTABLE_WIDTH = PAGE_WIDTH - 2 * MARGIN

class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_header_footer(num_pages)
            super().showPage()
        super().save()

    def draw_header_footer(self, page_count):
        self.saveState()
        # Suppress header and footer on Cover Page (Page 1)
        if self._pageNumber > 1:
            self.setFont("Helvetica-Bold", 8)
            self.setFillColor(colors.HexColor("#0f172a"))
            self.drawString(MARGIN, PAGE_HEIGHT - 24, "SpectraLabs  |  Master Startup & Engineering Build Plan (NITK Incubation)")
            
            # Header line
            self.setStrokeColor(colors.HexColor("#cbd5e1"))
            self.setLineWidth(0.5)
            self.line(MARGIN, PAGE_HEIGHT - 28, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 28)
            
            # Footer line
            self.line(MARGIN, 32, PAGE_WIDTH - MARGIN, 32)
            self.setFont("Helvetica", 7.5)
            self.setFillColor(colors.HexColor("#64748b"))
            self.drawString(MARGIN, 22, "SpectraLabs-Team/SpectraLabs · Commit 8c16619 on origin/main · Strictly Confidential")
            page_text = f"Page {self._pageNumber} of {page_count}"
            self.drawRightString(PAGE_WIDTH - MARGIN, 22, page_text)
        self.restoreState()

def create_styles():
    base = getSampleStyleSheet()
    styles = {}
    
    # Cover Page Styles
    styles['CoverPre'] = ParagraphStyle(
        'CoverPre', parent=base['Normal'],
        fontName='Helvetica-Bold', fontSize=8.5, leading=11,
        textColor=colors.HexColor('#0284c7'), spaceAfter=5,
        alignment=1, textTransform='uppercase'
    )
    styles['CoverTitle'] = ParagraphStyle(
        'CoverTitle', parent=base['Normal'],
        fontName='Helvetica-Bold', fontSize=26, leading=30,
        textColor=colors.HexColor('#0f172a'), spaceAfter=4,
        alignment=1
    )
    styles['CoverSubtitle'] = ParagraphStyle(
        'CoverSubtitle', parent=base['Normal'],
        fontName='Helvetica-Bold', fontSize=13, leading=16,
        textColor=colors.HexColor('#1e40af'), spaceAfter=8,
        alignment=1
    )
    styles['CoverDesc'] = ParagraphStyle(
        'CoverDesc', parent=base['Normal'],
        fontName='Helvetica', fontSize=8, leading=11.5,
        textColor=colors.HexColor('#475569'), spaceAfter=10,
        alignment=1
    )
    
    # Headings
    styles['ChapterBanner'] = ParagraphStyle(
        'ChapterBanner', parent=base['Normal'],
        fontName='Helvetica-Bold', fontSize=13.5, leading=16.5,
        textColor=colors.HexColor('#0f172a'), spaceBefore=0, spaceAfter=4
    )
    styles['SectionH2'] = ParagraphStyle(
        'SectionH2', parent=base['Normal'],
        fontName='Helvetica-Bold', fontSize=9.5, leading=12.5,
        textColor=colors.HexColor('#1e40af'), spaceBefore=6, spaceAfter=3
    )
    styles['SectionH3'] = ParagraphStyle(
        'SectionH3', parent=base['Normal'],
        fontName='Helvetica-Bold', fontSize=8, leading=10.5,
        textColor=colors.HexColor('#334155'), spaceBefore=4, spaceAfter=2
    )
    
    # Body text
    styles['Body'] = ParagraphStyle(
        'Body', parent=base['Normal'],
        fontName='Helvetica', fontSize=7.5, leading=10.5,
        textColor=colors.HexColor('#1e293b'), spaceAfter=4
    )
    styles['BulletText'] = ParagraphStyle(
        'BulletText', parent=base['Normal'],
        fontName='Helvetica', fontSize=7.2, leading=9.8,
        textColor=colors.HexColor('#334155'), spaceAfter=2,
        leftIndent=10, bulletIndent=3
    )
    
    # Table Styles (De-congested, Crisp & Readable)
    styles['TH'] = ParagraphStyle(
        'TH', parent=base['Normal'],
        fontName='Helvetica-Bold', fontSize=7.2, leading=9.6,
        textColor=colors.white
    )
    styles['TD'] = ParagraphStyle(
        'TD', parent=base['Normal'],
        fontName='Helvetica', fontSize=7.2, leading=9.8,
        textColor=colors.HexColor('#1e293b')
    )
    styles['TDBold'] = ParagraphStyle(
        'TDBold', parent=base['Normal'],
        fontName='Helvetica-Bold', fontSize=7.2, leading=9.8,
        textColor=colors.HexColor('#0f172a')
    )
    styles['TDHighlight'] = ParagraphStyle(
        'TDHighlight', parent=base['Normal'],
        fontName='Helvetica-Bold', fontSize=7.2, leading=9.8,
        textColor=colors.HexColor('#1e40af')
    )
    styles['TDSuccess'] = ParagraphStyle(
        'TDSuccess', parent=base['Normal'],
        fontName='Helvetica-Bold', fontSize=7.2, leading=9.8,
        textColor=colors.HexColor('#059669')
    )
    styles['TDMuted'] = ParagraphStyle(
        'TDMuted', parent=base['Normal'],
        fontName='Helvetica', fontSize=6.8, leading=9.0,
        textColor=colors.HexColor('#64748b')
    )
    
    # Card & Callout Styles
    styles['CardText'] = ParagraphStyle(
        'CardText', parent=base['Normal'],
        fontName='Helvetica', fontSize=7.5, leading=10.8,
        textColor=colors.HexColor('#1e293b')
    )
    styles['KpiVal'] = ParagraphStyle(
        'KpiVal', parent=base['Normal'],
        fontName='Helvetica-Bold', fontSize=13, leading=15,
        textColor=colors.HexColor('#0f172a'), alignment=1
    )
    styles['KpiLbl'] = ParagraphStyle(
        'KpiLbl', parent=base['Normal'],
        fontName='Helvetica-Bold', fontSize=6.8, leading=9,
        textColor=colors.HexColor('#64748b'), alignment=1, textTransform='uppercase'
    )
    styles['CodeBox'] = ParagraphStyle(
        'CodeBox', parent=base['Normal'],
        fontName='Courier', fontSize=6.5, leading=8.5,
        textColor=colors.HexColor('#0f172a')
    )
    
    return styles

def build_clean_table_style(header_bg='#0f172a', row_count=10, top_pad=5.0, bot_pad=5.0, left_pad=6.0, right_pad=6.0, zebra=True):
    """Generates an open, modern, uncluttered table style without vertical grid cages."""
    t_style = [
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor(header_bg)),
        ('ALIGN', (0,0), (-1,-1), 'LEFT'),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('TOPPADDING', (0,0), (-1,-1), top_pad),
        ('BOTTOMPADDING', (0,0), (-1,-1), bot_pad),
        ('LEFTPADDING', (0,0), (-1,-1), left_pad),
        ('RIGHTPADDING', (0,0), (-1,-1), right_pad),
        ('LINEBELOW', (0,0), (-1,0), 1.2, colors.HexColor('#0f172a')),
        ('LINEBELOW', (0,1), (-1,-1), 0.5, colors.HexColor('#e2e8f0')),
    ]
    if zebra:
        for r in range(1, row_count):
            if r % 2 == 0:
                t_style.append(('BACKGROUND', (0, r), (-1, r), colors.HexColor('#f8fafc')))
            else:
                t_style.append(('BACKGROUND', (0, r), (-1, r), colors.HexColor('#ffffff')))
    return TableStyle(t_style)

def build_callout(text, border_color="#2563eb", bg_color="#f8fafc", styles=None):
    p = Paragraph(text, styles['CardText'])
    t = Table([[p]], colWidths=[PRINTABLE_WIDTH])
    t.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor(bg_color)),
        ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
        ('LINEBEFORE', (0,0), (0,-1), 3.5, colors.HexColor(border_color)),
        ('TOPPADDING', (0,0), (-1,-1), 6.0),
        ('BOTTOMPADDING', (0,0), (-1,-1), 6.0),
        ('LEFTPADDING', (0,0), (-1,-1), 9.0),
        ('RIGHTPADDING', (0,0), (-1,-1), 9.0),
    ]))
    return t

def build_code_table(code_str, styles):
    pre = Preformatted(code_str, styles['CodeBox'])
    t = Table([[pre]], colWidths=[PRINTABLE_WIDTH])
    t.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#f8fafc')),
        ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
        ('TOPPADDING', (0,0), (-1,-1), 5.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 5.5),
        ('LEFTPADDING', (0,0), (-1,-1), 9.0),
        ('RIGHTPADDING', (0,0), (-1,-1), 9.0),
    ]))
    return t

def build_kpi_grid(kpis, styles):
    """kpis: list of (val, label, bg, border, val_color)"""
    cells = []
    col_w = (PRINTABLE_WIDTH) / len(kpis)
    for val, lbl, bg, border, vcol in kpis:
        val_style = ParagraphStyle('v', parent=styles['KpiVal'], textColor=colors.HexColor(vcol))
        p_val = Paragraph(val, val_style)
        p_lbl = Paragraph(lbl, styles['KpiLbl'])
        sub_t = Table([[p_val], [p_lbl]], colWidths=[col_w - 6])
        sub_t.setStyle(TableStyle([
            ('BACKGROUND', (0,0), (-1,-1), colors.HexColor(bg)),
            ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor(border)),
            ('TOPPADDING', (0,0), (-1,-1), 6.5),
            ('BOTTOMPADDING', (0,0), (-1,-1), 6.5),
            ('ALIGN', (0,0), (-1,-1), 'CENTER'),
        ]))
        cells.append(sub_t)
    
    grid = Table([cells], colWidths=[col_w] * len(kpis))
    grid.setStyle(TableStyle([
        ('ALIGN', (0,0), (-1,-1), 'CENTER'),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('LEFTPADDING', (0,0), (-1,-1), 3),
        ('RIGHTPADDING', (0,0), (-1,-1), 3),
        ('TOPPADDING', (0,0), (-1,-1), 0),
        ('BOTTOMPADDING', (0,0), (-1,-1), 0),
    ]))
    return grid

def generate_pdf():
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    output_pdf = os.path.join(repo_root, "SpectraLabs_Startup_Master_Build_Plan.pdf")
    
    doc = SimpleDocTemplate(
        output_pdf,
        pagesize=letter,
        leftMargin=MARGIN,
        rightMargin=MARGIN,
        topMargin=36,
        bottomMargin=36
    )
    
    styles = create_styles()
    f = [] # flowables
    
    # =========================================================================
    # PAGE 1: EXECUTIVE COVER PAGE & HERO DASHBOARD
    # =========================================================================
    f.append(Spacer(1, 14))
    f.append(Paragraph("INSTITUTIONAL QUANTITATIVE VENTURE MEMORANDUM &bull; NITK SURATHKAL", styles['CoverPre']))
    f.append(Paragraph("SpectraLabs", styles['CoverTitle']))
    f.append(Paragraph("Unified Master Startup & Engineering Build Plan", styles['CoverSubtitle']))
    f.append(Paragraph(
        "<b>India-First Quantitative Strategy Validation, Dynamic Risk Engine & Execution Ecosystem</b><br/>"
        "Complete institutional operational blueprint combining business strategy, financial capital allocation (Rs. 1.0L CDBE grant), "
        "forensic zero-cost audits, and actionable technical engineering sprint specifications for the 50-module architecture.",
        styles['CoverDesc']
    ))
    f.append(Spacer(1, 4))
    
    # Metadata Card Table (Spacious)
    meta_data = [
        [
            Paragraph("<b>Entity:</b> SpectraLabs Technologies", styles['TD']),
            Paragraph("<b>Incubation:</b> NITK Surathkal (CDBE Grant)", styles['TD'])
        ],
        [
            Paragraph("<b>Co-Founder & CEO:</b> Amogh R Gowda (3rd Yr IT, ex-NH66 Capital)", styles['TD']),
            Paragraph("<b>Grant Status:</b> Rs. 1,00,000 Approved (Pending Receipt)", styles['TDSuccess'])
        ],
        [
            Paragraph("<b>Co-Founder & CQO:</b> Pranathi Udaya Kumar (3rd Yr IT, Quant Risk)", styles['TD']),
            Paragraph("<b>Phase 0 Spend:</b> Strictly Rs. 0.00 (Zero Cash Burn)", styles['TDBold'])
        ],
        [
            Paragraph("<b>Academic Mentor:</b> Dr. Janani T (Asst. Professor, Dept. of IT)", styles['TD']),
            Paragraph("<b>Phase 1 Buffer:</b> Rs. 62,000 Preserved (62% Runway)", styles['TDHighlight'])
        ],
        [
            Paragraph("<b>Codebase:</b> 50 Modules · 4,090/5,000 Pts (81.8% Built)", styles['TD']),
            Paragraph("<b>Base Commit:</b> 8c16619 on origin/main", styles['TDMuted'])
        ]
    ]
    meta_table = Table(meta_data, colWidths=[PRINTABLE_WIDTH * 0.52, PRINTABLE_WIDTH * 0.48])
    meta_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#f8fafc')),
        ('BOX', (0,0), (-1,-1), 1, colors.HexColor('#cbd5e1')),
        ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor('#e2e8f0')),
        ('TOPPADDING', (0,0), (-1,-1), 5.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 5.5),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
        ('RIGHTPADDING', (0,0), (-1,-1), 8),
    ]))
    f.append(meta_table)
    f.append(Spacer(1, 14))
    
    # 4 Key Metric Cards
    kpis = [
        ("81.8%", "Platform Built (35/50 Complete)", "#eff6ff", "#bfdbfe", "#1d4ed8"),
        ("Rs. 1.0 Lakh", "CDBE Pre-Seed Grant", "#ecfdf5", "#a7f3d0", "#047857"),
        ("Rs. 62,000", "Permanent Cash Buffer", "#fef3c7", "#fde68a", "#b45309"),
        ("24+ Months", "Survival Runway Post-Grant", "#f5f3ff", "#ddd6fe", "#6d28d9"),
    ]
    f.append(build_kpi_grid(kpis, styles))
    f.append(Spacer(1, 16))
    
    # Executive Table of Contents (3-Part Master Roadmap)
    f.append(Paragraph("<b>COMPLETE DOCUMENT ROADMAP (PARTS I, II & III)</b>", styles['SectionH3']))
    toc_data = [
        [
            Paragraph("<b>PART I: STRATEGY & ARCHITECTURE</b><br/>"
                      "&bull; 1. Executive Summary & Quant Thesis<br/>"
                      "&bull; 2. Founders, Mentorship & 100% IP<br/>"
                      "&bull; 3. SEBI F&O Shifts & Competitors<br/>"
                      "&bull; 4. 50-Module Architecture Clusters<br/>"
                      "&bull; 5. SEBI Safe Harbor & BYOK Protocol", styles['TD']),
            Paragraph("<b>PART II: CAPITAL & ECONOMICS</b><br/>"
                      "&bull; 6. The Zero-Cost Stack Forensic Audit<br/>"
                      "&bull; 7. Capital Allocation & Runway Plan<br/>"
                      "&bull; 8. Pricing Strategy & RBI UPI AutoPay<br/>"
                      "&bull; 9. Go-To-Market & Viral Scorecard<br/>"
                      "&bull; 10. Legal, Security & Risk Mitigation", styles['TD']),
            Paragraph("<b>PART III: EXECUTION & COMMITMENTS</b><br/>"
                      "&bull; 11. 180-Day Execution Roadmap<br/>"
                      "&bull; 12. Strategic Sign-Off & Founder Commitments", styles['TD'])
        ]
    ]
    toc_table = Table(toc_data, colWidths=[PRINTABLE_WIDTH * 0.35, PRINTABLE_WIDTH * 0.35, PRINTABLE_WIDTH * 0.30])
    toc_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#ffffff')),
        ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
        ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor('#f1f5f9')),
        ('TOPPADDING', (0,0), (-1,-1), 6),
        ('BOTTOMPADDING', (0,0), (-1,-1), 6),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]))
    f.append(toc_table)
    f.append(PageBreak())
    
    # =========================================================================
    # PAGE 2: CHAPTER 1 & 2 — QUANT THESIS & FOUNDERS
    # =========================================================================
    f.append(Paragraph("1. Executive Summary & Institutional Quant Thesis", styles['ChapterBanner']))
    f.append(Paragraph(
        "Retail algorithmic trading in India is growing geometrically, yet retail participants face catastrophic failure. "
        "SEBI's landmark September 2024 study revealed that <b>93% of retail individual traders in equity F&O incurred net financial losses</b> "
        "between FY22 and FY24, totaling over <b>Rs. 1.81 lakh crore ($21.8B USD)</b> in collective losses. "
        "The top 1% of institutional market participants captured > 75% of total market net profits.",
        styles['Body']
    ))
    f.append(Spacer(1, 3))
    
    callout_p = (
        "<b>Target Persona: The Disillusioned Semi-Pro & Systematic Option Trader:</b><br/>"
        "SpectraLabs is engineered specifically for active F&O traders (1–2+ years experience) who have experienced retail drawdowns, "
        "reject fake Telegram finfluencer claims, and demand institutional capital preservation tools.<br/>"
        "<b>The 4 Root Causes of Retail Algorithmic Failure in India:</b><br/>"
        "<b>1. Selection Bias & Overfitting:</b> Iterating 100 indicator variations guarantees a curve-fitted backtest that collapses in live markets.<br/>"
        "<b>2. Phantom Fills & Tax Drag:</b> Existing backtesters ignore post-2024 SEBI taxes (0.1% STT on option sales, GST) and bid-ask half-spread penalties.<br/>"
        "<b>3. The Blank-Editor Intimidation:</b> 95% of active traders cannot write multi-threaded code, abandoning algos for discretionary gambling.<br/>"
        "<b>4. The Broker Paywall & Regulatory Trap:</b> Kite Connect charges Rs. 2,000/mo API fees, and unregulated bots violate SEBI guidelines."
    )
    f.append(build_callout(callout_p, "#dc2626", "#fef2f2", styles))
    f.append(Spacer(1, 5))
    
    f.append(Paragraph("The SpectraLabs Capital Preservation Solution", styles['SectionH2']))
    f.append(Paragraph(
        "SpectraLabs provides the mathematical armor required to survive Indian derivative markets: "
        "<b>(1) Anti-Curve-Fitting Engine (DSR & PBO)</b> penalizing backtests for trial counts to preserve real capital; "
        "<b>(2) Local Parquet Data Lake (10M bars/sec)</b> running instant backtests without broker rate limits; "
        "<b>(3) True Net Cost Engine</b> modeling 0.1% STT, exchange turnover fees, and half-spread impact; and "
        "<b>(4) Zero-Fee DhanHQ-First Broker Routing</b> with 1-Click SEBI safe harbor and forced parameter customization.",
        styles['Body']
    ))
    f.append(Spacer(1, 5))
    
    f.append(Paragraph("2. Founders, Mentorship & NITK Surathkal Incubation", styles['ChapterBanner']))
    founders_data = [
        [
            Paragraph("<b>Amogh R Gowda</b> — Co-Founder & CEO / Systems Architect<br/>"
                      "3rd-year B.Tech Information Technology, NITK Surathkal. Former Investment Analyst at <b>NH66 Capital</b>. "
                      "Specialized in distributed systems, Rust vectorized cores, DuckDB analytics, and broker API integrations.", styles['TD']),
            Paragraph("<b>Pranathi Udaya Kumar</b> — Co-Founder & CQO / Risk Architect<br/>"
                      "3rd-year B.Tech Information Technology, NITK Surathkal. Applied quant research in <b>Value at Risk (VaR)</b>, "
                      "CVaR, Extreme Value Theory, regime-switching jump models (M7), and statistical overfitting kernels.", styles['TD'])
        ],
        [
            Paragraph("<b>Dr. Janani T</b> — Faculty Technical Mentor<br/>"
                      "Assistant Professor, Dept. of Information Technology, NITK Surathkal. Mentors the founders on distributed computing resilience, "
                      "formal verification, algorithm correctness, and academic research publications.", styles['TD']),
            Paragraph("<b>NITK CDBE Grant & Governance</b><br/>"
                      "Approved <b>Rs. 1,00,000 Incubation Grant</b> (CDBE). 50/50 founder equity with 4-year reverse vesting (1-year cliff) and 10% ESOP.<br/>"
                      "<b>100% Founder IP (NISP 2019):</b> All code and algorithms 100% owned by founders, zero university liens.", styles['TD'])
        ]
    ]
    founders_table = Table(founders_data, colWidths=[PRINTABLE_WIDTH * 0.5, PRINTABLE_WIDTH * 0.5])
    founders_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#f8fafc')),
        ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
        ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor('#e2e8f0')),
        ('TOPPADDING', (0,0), (-1,-1), 5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 5),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
        ('RIGHTPADDING', (0,0), (-1,-1), 8),
    ]))
    f.append(founders_table)
    f.append(PageBreak())
    
    # =========================================================================
    # PAGE 3: CHAPTER 3 — SEBI F&O SHIFTS & COMPETITIVE TEARDOWN
    # =========================================================================
    f.append(Paragraph("3. The Indian Market Reality: SEBI F&O Overhaul & Competitor Teardown", styles['ChapterBanner']))
    f.append(Paragraph(
        "Between late 2024 and 2026, SEBI implemented the most aggressive structural overhaul in Indian derivatives history: "
        "<b>(1) Lot Sizes:</b> Minimum derivative contract value raised from Rs. 5L to Rs. 15L–20L; "
        "<b>(2) Expiry Rationalization:</b> Restricted to 1 benchmark index per exchange (NSE: Nifty, BSE: Sensex), killing 0-DTE daily rolling gambling; "
        "<b>(3) STT Hike:</b> Increased by 60% on option sales (0.0625% to 0.1%); "
        "<b>(4) Upfront Margins:</b> Banning intraday leverage on option buying. "
        "<i>Impact:</i> Naive scalping bots died; systematic, multi-leg hedged quantitative strategies (Iron Condors, Straddles, Factor Momentum) survived.",
        styles['Body']
    ))
    f.append(Spacer(1, 5))
    
    f.append(Paragraph("Competitive Teardown: SpectraLabs vs. Incumbents", styles['SectionH2']))
    comp_headers = ["Dimension", "Tradetron", "Streak (Zerodha)", "AlgoTest / Quantman", "SpectraLabs (Our Platform)"]
    comp_rows = [
        ["Core Value Prop", "Algo marketplace & auto", "Visual scanner & alerts", "Retail option testing", "Capital Preservation & Quant Validation"],
        ["Overfitting Defense", "NONE (Gross P&L only)", "NONE (Sampled charts)", "NONE (Single-curve)", "Full DSR, PBO & MinTRL (M4, M50)"],
        ["Engine Speed", "Minutes (Cloud queue)", "Moderate (Sampled)", "5–15 seconds", "< 200ms (10M bars/sec Parquet)"],
        ["Indian F&O Costs", "Basic flat slippage", "Brokerage only", "Basic slippage + taxes", "Exact STT (0.1%), GST, Half-Spread"],
        ["Broker API Barrier", "High monthly add-ons", "Kite Connect (Rs. 2,000/mo)", "Credit-based rate limits", "100% Free Developer APIs via DhanHQ"],
        ["SEBI Safe Harbor", "Unregulated auto-order", "Alert-based only", "Broker API forwarder", "1-Click Modal + Mandatory Customization"],
        ["Historical Depth", "1–3 Years", "1–3 Years", "3–5 Years", "Full 10-Year 1-Min NSE/BSE Lake"],
        ["Pricing Model", "Rs. 1,500–15,000/mo", "Rs. 400–1,000/mo", "Credit-based (Rs. 1/test)", "Rs. 0 / Rs. 499 / Rs. 1,499 / Rs. 7,999"]
    ]
    
    comp_table_data = [[Paragraph(h, styles['TH']) for h in comp_headers]]
    for r in comp_rows:
        row_cells = []
        for idx, c in enumerate(r):
            if idx == 0:
                row_cells.append(Paragraph(f"<b>{c}</b>", styles['TDBold']))
            elif idx == 4:
                row_cells.append(Paragraph(f"<b>{c}</b>", styles['TDHighlight']))
            else:
                row_cells.append(Paragraph(c, styles['TD']))
        comp_table_data.append(row_cells)
        
    comp_table = Table(comp_table_data, colWidths=[75, 105, 105, 110, 145])
    comp_table.setStyle(build_clean_table_style(header_bg='#0f172a', row_count=len(comp_table_data), top_pad=5.5, bot_pad=5.5, left_pad=6.5, right_pad=6.5, zebra=False))
    for r_idx in range(1, len(comp_table_data)):
        bg = colors.HexColor('#f8fafc') if r_idx % 2 == 0 else colors.HexColor('#ffffff')
        comp_table.setStyle(TableStyle([
            ('BACKGROUND', (0, r_idx), (3, r_idx), bg),
            ('BACKGROUND', (4, r_idx), (4, r_idx), colors.HexColor('#eff6ff')),
        ]))
    f.append(comp_table)
    f.append(Spacer(1, 6))
    
    f.append(Paragraph("Unfair Moats & Regulatory Positioning", styles['SectionH2']))
    f.append(Paragraph(
        "&bull; <b>The Anti-Finfluencer Alignment:</b> SEBI circulars bar brokers from associating with unregistered finfluencers. SpectraLabs sells zero stock tips; it provides the mathematical audit software that exposes fake performance.<br/>"
        "&bull; <b>DhanHQ-First Free Integration:</b> Incumbents force users onto Zerodha's Rs. 2,000/mo Kite fee; SpectraLabs anchors to Dhan's 100% free developer APIs for zero-friction user onboarding.<br/>"
        "&bull; <b>The Overfitting Firewall:</b> First Indian platform implementing Bailey & López de Prado's Deflated Sharpe Ratio (DSR), PBO, and MinTRL.<br/>"
        "&bull; <b>Zero-Royalty Economics:</b> Competitors pay Rs. 15L–50L/year for exchange feeds; SpectraLabs BYOK incurs Rs. 0 data royalty.<br/>"
        "&bull; <b>1-Click Safe Harbor:</b> Non-advisory client-confirmed execution with forced parameter customization eliminates algorithmic trading liability.",
        styles['Body']
    ))
    f.append(PageBreak())
    
    # =========================================================================
    # PAGE 4: CHAPTER 4 — 50-MODULE ARCHITECTURE CLUSTERS
    # =========================================================================
    f.append(Paragraph("4. 50-Module Technical Architecture & Subsystem Clusters", styles['ChapterBanner']))
    f.append(Paragraph(
        "SpectraLabs is built across 50 modular microservices (4,090 / 5,000 points · <b>81.8% complete</b>). "
        "The architecture is organized into 6 core operational clusters with strict boundary isolation:",
        styles['Body']
    ))
    f.append(Spacer(1, 4))
    
    clusters_data = [
        [
            Paragraph("<b>Cluster A: Platform Security & Governance (100% Ready)</b><br/>"
                      "M19 User Auth, M20 Platform Ops (Sentry DSN), M21 Admin Console, M28 Cloudflare R2 Backups, "
                      "M29 CSV Injection Escaping, M30 Turnstile CAPTCHA & TOTP 2FA, M31 AES-256-GCM Keyring, M32 WASM Sandboxing.", styles['TD']),
            Paragraph("<b>Cluster B: Quant Research & Strategy Studio (85% Ready)</b><br/>"
                      "M1 Data Studio, M2 Monaco Studio, M3 Rust Vector Engine, M4 DSR/PBO Validation, M5 Experiment Registry, "
                      "M39 Quant DSL Parser, M40 Visual Builder, M48 5 Pre-Built Strategy Templates.", styles['TD'])
        ],
        [
            Paragraph("<b>Cluster C: Risk Attribution & Portfolio Lab (100% Ready)</b><br/>"
                      "M6 Survival Lab, M7 3-State HMM Jump Model, M8 Risk Center, M9 Paper Engine, M10 Paper Drift Gap, "
                      "M11 Brinson P&L Attribution, M12 Alpha Workbench, M15 Portfolio Lab (MPT/HRP), M16 PDF Tear-Sheets, M42 Dividends & Baskets.", styles['TD']),
            Paragraph("<b>Cluster D: Market Data & Analytics (75% Ready)</b><br/>"
                      "M24 Multi-Asset Modeling, M34 Fundamentals Ingestion, M35 25+ Indicators, M36 Canvas Drawings, "
                      "M37 Multi-Factor Screener, M38 Altman Z-Score, M43 FRED Macro Cues (100%), M49 10-Yr Parquet Lake.", styles['TD'])
        ],
        [
            Paragraph("<b>Cluster E: Indian Broker Routing & Execution (Launch Core)</b><br/>"
                      "M46 DhanHQ-First Free API & Zerodha Kite Secondary Adapters, Indian Options Greeks, 0.1% STT & Half-Spread Engine.<br/>"
                      "1-Click SEBI Modal with Mandatory Parameter Customization Rule.<br/>"
                      "M47 Razorpay UPI Autopay & Automated 18% GST Invoicing (100% Done).", styles['TDHighlight']),
            Paragraph("<b>Cluster F: Growth & Viral Engagement (85% Ready)</b><br/>"
                      "M18 9:00 AM Pre-Market Card (100%), M22 Learning Center, M23 Guided Tour, M27 Telegram Alert Dispatcher (100%), "
                      "M41 Nightly EOD Scanner Daemon (100%), M50 Strategy X-Ray & Tax Leakage Calculator.", styles['TDSuccess'])
        ]
    ]
    clusters_table = Table(clusters_data, colWidths=[PRINTABLE_WIDTH * 0.5, PRINTABLE_WIDTH * 0.5])
    clusters_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#f8fafc')),
        ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
        ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor('#e2e8f0')),
        ('TOPPADDING', (0,0), (-1,-1), 6.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 6.5),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
        ('RIGHTPADDING', (0,0), (-1,-1), 8),
    ]))
    f.append(clusters_table)
    f.append(Spacer(1, 10))
    
    arch_principles = (
        "<b>CORE ARCHITECTURAL GUARANTEES:</b><br/>"
        "&bull; <b>Zero Look-Ahead Bias:</b> Streaming bar-by-bar evaluation in Rust; future data slices are physically inaccessible (M26 verified).<br/>"
        "&bull; <b>Sub-Millisecond Execution:</b> In-memory vector scans process 10,000,000 bars/sec via DuckDB columnar queries on local NVMe.<br/>"
        "&bull; <b>Untrusted Strategy Sandboxing:</b> User strategies run inside WebAssembly instances with strict 64MB RAM and fuel cycle quotas."
    )
    f.append(build_callout(arch_principles, "#0f172a", "#f1f5f9", styles))
    f.append(PageBreak())
    
    # =========================================================================
    # PAGE 5: CHAPTER 5 — SEBI SAFE HARBOR & BYOK PROTOCOL
    # =========================================================================
    f.append(Paragraph("5. SEBI Safe Harbor & Zero-Royalty BYOK Broker Protocol", styles['ChapterBanner']))
    f.append(Paragraph(
        "Operating an unauthorized algorithmic trading platform risks criminal and regulatory action under SEBI IA/RA regulations. "
        "SpectraLabs operates strictly under a <b>Non-Advisory Technology Provider Safe Harbor</b>:",
        styles['Body']
    ))
    f.append(Spacer(1, 4))
    
    safe_harbor_box = (
        "<b>THE 1-CLICK HUMAN EXECUTION PROTOCOL & TEMPLATE RULE:</b><br/>"
        "Fully automated, unattended trade dispatch is disabled for retail accounts. When a strategy signals an entry/exit:<br/>"
        "1. <b>Mandatory Parameter Customization:</b> All 5 pre-built strategy templates (M48) are designated as "
        "<b>Open Academic Research Baselines</b>. To arm live or paper execution, the user MUST adjust at least one parameter "
        "(stop-loss %, strike offset, or size), legally establishing sole client algorithmic authorship.<br/>"
        "2. SpectraLabs triggers an interactive <b>1-Click Confirmation Modal</b> displaying: Symbol, Expiry, Strike, Limit Price, "
        "Estimated STT (0.1%), Broker Charges, and Exchange Slippage.<br/>"
        "3. The user physically clicks <b>'Confirm & Transmit Order'</b>.<br/>"
        "4. Legally, the order is executed as an <b>unsolicited, client-initiated, non-discretionary order</b> under the user's personal broker agreement.<br/>"
        "5. <b>Zero Royalty Liability:</b> By routing via user BYOK developer keys (DhanHQ/Kite), SpectraLabs incurs <b>Rs. 0 in exchange redistribution fees</b>."
    )
    f.append(build_callout(safe_harbor_box, "#059669", "#f0fdf4", styles))
    f.append(Spacer(1, 6))
    
    f.append(Paragraph("Strategic Architecture: Bring-Your-Own-Key (BYOK) vs. Incumbents", styles['SectionH2']))
    byok_headers = ["Strategic Dimension", "Traditional Centralized Platform", "SpectraLabs BYOK Architecture"]
    byok_rows = [
        ["Broker API Barrier", "Rs. 2,000/mo Kite Connect developer fee", "100% Free Developer APIs via DhanHQ (Rs. 0/mo)"],
        ["Exchange Royalty Fees", "Rs. 15L–50L/year mandatory data redist. license", "Rs. 0.00 (Direct client developer credentials)"],
        ["Regulatory Exposure", "High risk under SEBI algorithmic trading bans", "Full SEBI Safe Harbor (1-Click Client Modal)"],
        ["Template Legal Status", "Proprietary black-box signals (High IA risk)", "Academic Baselines with Mandatory Customization"],
        ["API Key Security", "Centralized server plaintext/hash storage", "Zero-Knowledge Local AES-256-GCM Envelope (M31)"]
    ]
    byok_table_data = [[Paragraph(h, styles['TH']) for h in byok_headers]]
    for r in byok_rows:
        byok_table_data.append([
            Paragraph(f"<b>{r[0]}</b>", styles['TDBold']),
            Paragraph(r[1], styles['TD']),
            Paragraph(f"<b>{r[2]}</b>", styles['TDHighlight'])
        ])
    byok_table = Table(byok_table_data, colWidths=[115, 210, 215])
    byok_table.setStyle(build_clean_table_style(header_bg='#0f172a', row_count=len(byok_table_data), top_pad=5.5, bot_pad=5.5, left_pad=7.0, right_pad=7.0))
    f.append(byok_table)
    f.append(Spacer(1, 8))
    
    f.append(Paragraph("Zero-Knowledge Keyring (M31) & B2B Multiplier (M16)", styles['SectionH2']))
    f.append(Paragraph(
        "&bull; <b>Envelope Encryption:</b> Broker API credentials are encrypted with AES-256-GCM using unique Key Encryption Keys (KEKs) stored in local hardware keyrings. Cloudflare R2 backups store only raw ciphertexts.<br/>"
        "&bull; <b>B2B Enterprise Multiplier:</b> 5,000+ SEBI RIAs & PMS desks need compliant client reports. Selling just 5 institutional licenses at Rs. 69,999/yr yields Rs. 3.5L upfront recurring revenue.",
        styles['Body']
    ))
    f.append(PageBreak())
    
    # =========================================================================
    # PAGE 6: CHAPTER 6 — THE ZERO-COST STACK & SLIDE 11 TEARDOWN
    # =========================================================================
    f.append(Paragraph("6. The Zero-Cost Stack & Cost-Cutting Forensic Audit", styles['ChapterBanner']))
    f.append(Paragraph(
        "In the NITK Pitch Deck 2026 (Slide 11), a previous draft proposed a bloated <b>Rs. 1,13,000 budget</b>. "
        "A forensic audit reveals that <b>over 66% was pure waste</b>: triple cloud overlaps (Railway + Neon + AWS EC2 = Rs. 45k!), "
        "paying for enterprise tiers of free developer tools, and omitting the single most critical asset (the 10-Yr Parquet Dataset).",
        styles['Body']
    ))
    f.append(Spacer(1, 3))
    
    budget_headers = ["Line Item", "Slide 11 Proposal (Bloated)", "SpectraLabs Lean Stack Architecture", "Optimized", "Real Savings"]
    budget_rows = [
        ["1. Backend", "Railway: Rs. 18,000", "Hetzner Dedicated Bare-Metal Cloud VPS (6-mo buffer)", "Rs. 8,400", "+Rs. 9,600"],
        ["2. Database", "Neon PostgreSQL: Rs. 9,000", "Self-Hosted Docker PostgreSQL 16 on same VPS", "Rs. 0", "+Rs. 9,000"],
        ["3. Compute", "AWS EC2: Rs. 18,000", "Rust Vector Core & WASM runtime on same VPS", "Rs. 0", "+Rs. 18,000"],
        ["4. Storage", "Cloudflare: Rs. 6,000", "Cloudflare R2 Free Tier (10 GB/mo & Zero Egress)", "Rs. 0", "+Rs. 6,000"],
        ["5. CI/CD", "GitHub Team: Rs. 6,000", "GitHub Standard Free Tier (Unlimited Repos & CI)", "Rs. 0", "+Rs. 6,000"],
        ["6. Errors", "Sentry Team: Rs. 8,000", "Sentry Developer Free Tier (5k errors/mo)", "Rs. 0", "+Rs. 8,000"],
        ["7. Security", "RSIO Assessment: Rs. 10,000", "In-House CI Fuzzing, Semgrep, Trivy & Gitleaks", "Rs. 0", "+Rs. 10,000"],
        ["8. Domain", "Namecheap: Rs. 6,000", "Cloudflare Registrar At-Cost (.io/.in 2 Years)", "Rs. 1,800", "+Rs. 4,200"],
        ["9. Broker API", "Kite API: Rs. 6,000", "DhanHQ Free API (Dev) + 1-Mo Kite Testing Pass", "Rs. 2,000", "+Rs. 4,000"],
        ["10. QA Load", "Testscenario: Rs. 6,000", "Open-Source Locust & k6 Load Testing in CI", "Rs. 0", "+Rs. 6,000"],
        ["11. Legal MCA", "MCA: Rs. 12,000", "SPICe+ Private Limited / LLP Incorporation", "Rs. 10,000", "+Rs. 2,000"],
        ["12. Trademark", "TM: Rs. 5,000", "Startup/Student Concession Form TM-A", "Rs. 4,500", "+Rs. 500"],
        ["13. Buffer", "Buffer: Rs. 3,000", "Digital Signature (DSC) & Stamp Duty Buffer", "Rs. 2,500", "+Rs. 500"],
        ["14. Data Lake", "Unbudgeted: Rs. 0", "10-Year 1-Min Clean NSE Parquet Dataset (M49)", "Rs. 6,500", "-Rs. 6,500"],
        ["15. Counsel", "Unbudgeted: Rs. 0", "Fintech Attorney 1-Click Safe Harbor Review", "Rs. 2,300", "-Rs. 2,300"],
    ]
    
    b_table_data = [[Paragraph(h, styles['TH']) for h in budget_headers]]
    for r in budget_rows:
        row = [
            Paragraph(f"<b>{r[0]}</b>", styles['TDBold']),
            Paragraph(r[1], styles['TD']),
            Paragraph(r[2], styles['TD']),
            Paragraph(f"<b>{r[3]}</b>", styles['TDBold']),
            Paragraph(r[4], styles['TDSuccess'] if "+" in r[4] else styles['TD'])
        ]
        b_table_data.append(row)
        
    b_table = Table(b_table_data, colWidths=[65, 115, 195, 75, 90])
    b_table.setStyle(build_clean_table_style(header_bg='#0f172a', row_count=len(b_table_data), top_pad=4.0, bot_pad=4.0, left_pad=6.0, right_pad=6.0))
    f.append(b_table)
    f.append(Spacer(1, 8))
    
    tot_kpis = [
        ("Rs. 1,13,000", "Slide 11 Proposal (Bloated)", "#fef2f2", "#fecaca", "#dc2626"),
        ("Rs. 38,000", "Total Deployed from Grant", "#eff6ff", "#bfdbfe", "#1d4ed8"),
        ("Rs. 62,000", "Runway Preserved in Bank (62%)", "#ecfdf5", "#a7f3d0", "#047857"),
        ("+Rs. 75,000", "Net Cash Savings Achieved", "#fef3c7", "#fde68a", "#b45309"),
    ]
    f.append(build_kpi_grid(tot_kpis, styles))
    f.append(PageBreak())
    
    # =========================================================================
    # PAGE 7: CHAPTER 7 & 8 — CAPITAL ALLOCATION & PRICING
    # =========================================================================
    f.append(Paragraph("7. Comprehensive Capital Allocation & Financial Runway Plan", styles['ChapterBanner']))
    f.append(Paragraph(
        "Capital discipline is our core operational competency. The Rs. 1,00,000 CDBE Incubation Grant is deployed strictly across two phases: "
        "<b>Phase 0 (Right Now):</b> Strictly Rs. 0.00 cash burn. Engineering runs on local machines, Docker, and free DhanHQ APIs. "
        "<b>Phase 1 (Post-Disbursement):</b> Exactly Rs. 38,000 deployed; Rs. 62,000 (62%) locked in the bank, providing <b>24+ months of runway</b>. "
        "Our financial projections rigorously factor in <b>18% monthly retail churn</b> and <b>~20% net deductions</b> (18% GST + 2% gateway haircut).",
        styles['Body']
    ))
    f.append(Spacer(1, 3))
    
    f.append(Paragraph("18-Month Churn-Adjusted Cashflow & Runway Sensitivity Analysis", styles['SectionH2']))
    sens_headers = ["Scenario", "Month 3 MRR", "Month 6 MRR", "Month 12 MRR", "Month 18 MRR", "Bank Cash at M18", "Solvency Verdict"]
    sens_rows = [
        ["Conservative (18% Churn)", "Rs. 0", "Rs. 2,998 (2 Pro)", "Rs. 6,396 (5 Pro mix)", "Rs. 11,992 (8 Pro net)", "Rs. 54,600", "100% Solvent / Profitable"],
        ["Base Case (Churn-Adj)", "Rs. 2,998 (2 Pro)", "Rs. 11,992 (8 Pro net)", "Rs. 38,970 (26 Pro net)", "Rs. 89,940 (60 Pro net)", "Rs. 2,42,000", "Self-Funded Compounder"],
        ["Bull Case (Annual Shift)", "Rs. 7,495 (5 Pro)", "Rs. 35,976 (24 Pro)", "Rs. 1,19,920 (80 Pro)", "Rs. 2,99,800 (200 Pro)", "Rs. 7,65,000", "Pre-Seed Scale Ready"]
    ]
    sens_table_data = [[Paragraph(h, styles['TH']) for h in sens_headers]]
    for r in sens_rows:
        sens_table_data.append([
            Paragraph(f"<b>{r[0]}</b>", styles['TDBold']),
            Paragraph(r[1], styles['TD']),
            Paragraph(r[2], styles['TD']),
            Paragraph(r[3], styles['TD']),
            Paragraph(r[4], styles['TD']),
            Paragraph(f"<b>{r[5]}</b>", styles['TDHighlight']),
            Paragraph(r[6], styles['TDSuccess'])
        ])
    sens_table = Table(sens_table_data, colWidths=[105, 65, 75, 75, 80, 75, 85])
    sens_table.setStyle(build_clean_table_style(header_bg='#0f172a', row_count=len(sens_table_data), top_pad=5.0, bot_pad=5.0, left_pad=5.0, right_pad=5.0))
    f.append(sens_table)
    f.append(Spacer(1, 5))
    
    f.append(Paragraph("8. Pricing Strategy, Unit Economics & Cashflow Acceleration", styles['ChapterBanner']))
    f.append(Paragraph(
        "Pricing is anchored to Indian retail trader psychology and UPI mandate limits. "
        "Domestic billing is powered by <b>Razorpay UPI Autopay</b> (PhonePe, GPay) and cards with automated 18% GST invoices:",
        styles['Body']
    ))
    f.append(Spacer(1, 3))
    
    price_headers = ["Tier", "Monthly Fee", "Annual Upfront", "Target Segment", "Key Capabilities & Access Limits"]
    price_rows = [
        ["Free Forever", "Rs. 0", "Rs. 0", "Students & Novices", "EOD NSE 500 screener, 5 backtests/day (3-yr lookback), Public Strategy X-Ray."],
        ["Quant Starter", "Rs. 499 / mo", "Rs. 4,499 / yr (-25%)", "Active F&O Retail", "Unlimited 10-Yr 1-min backtests, 5 academic templates, 9 AM card, full DSR/PBO."],
        ["Pro Trader", "Rs. 1,499 / mo", "Rs. 11,999 / yr (-33%)", "Semi-Pro Option Sellers", "DhanHQ free API + Kite routing, 1-Click execution modal, live Greeks, 0.1% STT engine."],
        ["Institutional", "Rs. 7,999 / mo", "Rs. 69,999 / yr", "SEBI PMS / RAs", "Portfolio Lab (M15), white-label PDF client tear-sheets (M16), audit trail logs."]
    ]
    price_table_data = [[Paragraph(h, styles['TH']) for h in price_headers]]
    for r in price_rows:
        price_table_data.append([
            Paragraph(f"<b>{r[0]}</b>", styles['TDBold']),
            Paragraph(f"<b>{r[1]}</b>", styles['TDHighlight']),
            Paragraph(r[2], styles['TDSuccess']),
            Paragraph(r[3], styles['TD']),
            Paragraph(r[4], styles['TD'])
        ])
    price_table = Table(price_table_data, colWidths=[75, 75, 80, 100, 210])
    price_table.setStyle(build_clean_table_style(header_bg='#0f172a', row_count=len(price_table_data), top_pad=5.0, bot_pad=5.0, left_pad=6.5, right_pad=6.5))
    f.append(price_table)
    f.append(Spacer(1, 5))
    
    cashflow_math = (
        "<b>THE ANNUAL CASHFLOW ACCELERATOR & CHURN DEFENSE:</b><br/>"
        "&bull; <b>3 Annual Pro Subscriptions (Rs. 11,999 &times; 3 = Rs. 35,997)</b> recovers 100% of our entire Phase 1 capital outlay (Rs. 38,000) on day one!<br/>"
        "&bull; <b>Churn Immunization:</b> Annual upfront plans (-33% discount) bypass 18% monthly retail churn, locking in full 12-month LTV upfront.<br/>"
        "&bull; <b>Net Gateway & Tax Realism:</b> Modeling 18% GST and 2% Razorpay fees, net realization is ~80% of top-line subscription revenue.<br/>"
        "&bull; <b>Cashflow Breakeven:</b> Fixed cloud burn is ~Rs. 2,500/mo. Just <b>3 monthly Pro</b> or <b>1 Annual Pro subscriber</b> achieves operational cashflow profitability.<br/>"
        "&bull; <b>RBI UPI AutoPay Compliance:</b> All plans fall strictly within the RBI Rs. 15,000 frictionless e-mandate limit, guaranteeing zero OTP drop-offs on renewal."
    )
    f.append(build_callout(cashflow_math, "#2563eb", "#eff6ff", styles))
    f.append(PageBreak())
    
    # =========================================================================
    # PAGE 8: CHAPTER 9 & 10 — GTM VIRAL ENGINE & RISK MATRIX
    # =========================================================================
    f.append(Paragraph("9. Go-To-Market (GTM) & Zero-CAC Viral Distribution", styles['ChapterBanner']))
    f.append(Paragraph(
        "Paid user acquisition in Indian fintech costs Rs. 1,500–3,000 per funded user. SpectraLabs operates with a <b>strict Rs. 0 ad budget</b>. "
        "Distribution is powered by three viral product-led pillars:",
        styles['Body']
    ))
    f.append(Spacer(1, 3))
    
    gtm_data = [
        [
            Paragraph("<b>Pillar 1: Strategy X-Ray & Tax Leakage Calculator (M50)</b><br/>"
                      "Free public audit tool at <code>spectralabs.io/scorecard</code>. Traders upload backtest CSVs or trade logs. In &lt;300ms, calculates: "
                      "<b>(1) True Net Realized P&L</b> deducting 0.1% STT on option sales and half-spread drag vs gross claims; "
                      "<b>(2) DSR & PBO Overfitting Grade</b> (A through F); "
                      "<b>(3) Viral Badges</b> (<i>'Gross Rs. +4.2L &rarr; Net Rs. -80k after STT · Audited by SpectraLabs'</i>) shared on X and Telegram.", styles['TD']),
            Paragraph("<b>Pillar 2: Dhan Developer Ecosystem & NITK Seed (M10 & M46)</b><br/>"
                      "Official DhanHQ developer community integration; positioned as Dhan's primary quantitative backtesting engine. "
                      "Host quant trading bootcamps at NITK Surathkal with Dr. Janani T, seeding 200+ engineering quants. "
                      "Feature the <b>Execution Decay Score (M10)</b> measuring real-world slippage loss between backtest, paper, and live broker execution.", styles['TD'])
        ]
    ]
    gtm_table = Table(gtm_data, colWidths=[PRINTABLE_WIDTH * 0.5, PRINTABLE_WIDTH * 0.5])
    gtm_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#f8fafc')),
        ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
        ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor('#e2e8f0')),
        ('TOPPADDING', (0,0), (-1,-1), 5.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 5.5),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
        ('RIGHTPADDING', (0,0), (-1,-1), 8),
    ]))
    f.append(gtm_table)
    f.append(Spacer(1, 6))
    
    f.append(Paragraph("10. Legal, Security & Comprehensive Risk Mitigation Matrix", styles['ChapterBanner']))
    f.append(Paragraph(
        "SpectraLabs integrates enterprise security, churn defense, and regulatory safeguards into every architectural layer:",
        styles['Body']
    ))
    f.append(Spacer(1, 3))
    
    risk_headers = ["Risk Domain", "Prob", "Impact", "Threat Scenario", "Mitigation Protocol"]
    risk_rows = [
        ["1. SEBI Regulatory", "Low", "High", "SEBI IA/RA algorithmic trading circular crackdowns", "Mandatory parameter customization on templates (M48); 1-Click human modal; non-advisory safe harbor."],
        ["2. Broker API Outage", "Med", "Med", "DhanHQ or Kite WebSocket drops during volatility", "Automatic REST poll fallback; fail-safe execution modal alert notifications."],
        ["3. Infrastructure", "Low", "Med", "Hetzner VPS hardware or datacenter network outage", "Daily encrypted R2 backups (M28); Docker rebuild &lt; 10 mins."],
        ["4. Secret Token Leak", "V.Low", "High", "Broker API keys compromised in breach", "AES-256-GCM envelope encryption (M31); zero-knowledge keyrings."],
        ["5. Retail Churn Risk", "Med", "Med", "15–20% monthly churn during choppy market drawdowns", "Annual upfront discount incentives (-33%); viral Strategy X-Ray utility."],
        ["6. User Loss Claims", "Low", "Med", "Trader blames platform analytics for trading losses", "Mandatory statutory disclaimers; non-discretionary execution TOS."],
        ["7. Capital Exhaustion", "V.Low", "High", "Grant funds depleted before reaching breakeven", "Rs. 62k permanent bank buffer (62%); breakeven at 2–3 Pro users."]
    ]
    risk_table_data = [[Paragraph(h, styles['TH']) for h in risk_headers]]
    for r in risk_rows:
        risk_table_data.append([
            Paragraph(f"<b>{r[0]}</b>", styles['TDBold']),
            Paragraph(r[1], styles['TD']),
            Paragraph(f"<b>{r[2]}</b>", styles['TDHighlight'] if r[2] == "High" else styles['TD']),
            Paragraph(r[3], styles['TD']),
            Paragraph(r[4], styles['TD'])
        ])
    risk_table = Table(risk_table_data, colWidths=[85, 38, 42, 160, 215])
    risk_table.setStyle(build_clean_table_style(header_bg='#0f172a', row_count=len(risk_table_data), top_pad=4.5, bot_pad=4.5, left_pad=6.5, right_pad=6.5))
    f.append(risk_table)
    f.append(PageBreak())
    
    # =========================================================================
    # PAGE 9: CHAPTER 11 & 12 — ROADMAP & FOUNDER SIGN-OFF
    # =========================================================================
    f.append(Paragraph("11. 180-Day Execution Roadmap & Milestone Schedule", styles['ChapterBanner']))
    f.append(Paragraph(
        "Structured execution timeline from incubation setup to commercial self-sufficiency:",
        styles['Body']
    ))
    f.append(Spacer(1, 3))
    
    m_headers = ["Month", "Phase", "Product Engineering Deliverables", "Customer Validation & Traction", "Capital Deployed"]
    m_rows = [
        ["Month 1", "Phase 0/1", "CDBE Grant receipt; SPICe+ MCA incorporation; deploy Hetzner VPS & PostgreSQL; integrate DhanHQ free dev API.", "50+ NITK student quant interviews; survey on F&O options slippage & STT drag.", "Rs. 20,200 (Legal + Server)"],
        ["Month 2", "Phase 1", "M46 DhanHQ-first adapter + Kite secondary; forced parameter customization rule; 5 academic templates (M48); ingest Parquet lake.", "Private beta with 25 NITK traders & Dhan developer community.", "Rs. 8,500 (Parquet + Kite)"],
        ["Month 3", "Phase 1", "M50 Strategy X-Ray & Tax Leakage Calculator; Razorpay UPI Autopay (M47); 9 AM pre-market card (M18).", "Launch spectralabs.io/scorecard; 500+ viral audits across X/Telegram.", "Rs. 9,300 (Domain + Counsel)"],
        ["Month 4", "Commercial", "PUBLIC COMMERCIAL LAUNCH: Free Tier & Quant Starter (Rs. 499/mo, Rs. 4,499/yr); Telegram alerts (M27).", "Onboard 500 registered users; 20 paying subscribers (Breakeven achieved).", "Rs. 0 (Cloud Credits)"],
        ["Month 5", "Scale", "Pro Trader Tier (Rs. 1,499/mo, Rs. 11,999/yr); Portfolio Lab (M15); boutique PMS tear-sheets (M16).", "Sign 5 boutique PMS / Research Analyst pilots; Dhan partner showcase.", "Rs. 0 (Cloud Credits)"],
        ["Month 6", "Review", "CDBE Grant Milestone Review; cross Rs. 50k MRR; initiate Phase 2 Strategy Passport (M13).", "1,500+ registered quants; Rs. 50,000+ preserved in bank cash.", "Rs. 0 (Profitable)"]
    ]
    m_table_data = [[Paragraph(h, styles['TH']) for h in m_headers]]
    for r in m_rows:
        m_table_data.append([
            Paragraph(f"<b>{r[0]}</b>", styles['TDBold']),
            Paragraph(r[1], styles['TD']),
            Paragraph(r[2], styles['TD']),
            Paragraph(r[3], styles['TD']),
            Paragraph(f"<b>{r[4]}</b>", styles['TDHighlight'])
        ])
    m_table = Table(m_table_data, colWidths=[50, 50, 175, 155, 110])
    m_table.setStyle(build_clean_table_style(header_bg='#0f172a', row_count=len(m_table_data), top_pad=4.5, bot_pad=4.5, left_pad=6.5, right_pad=6.5))
    f.append(m_table)
    f.append(Spacer(1, 10))
    
    f.append(Paragraph("12. Strategic Sign-Off & Founder Commitments", styles['ChapterBanner']))
    f.append(Paragraph(
        "This document constitutes the official, binding strategic build plan and operational playbook for <b>SpectraLabs</b>. "
        "Every engineering sprint and financial commitment strictly adheres to the capital preservation covenants, "
        "regulatory safe harbor boundaries, and mathematical rigor detailed herein.",
        styles['Body']
    ))
    f.append(Spacer(1, 8))
    
    # Signature Block
    sig_data = [
        [
            Paragraph("<b>Amogh R Gowda</b><br/>Co-Founder & Chief Executive Officer<br/>SpectraLabs", styles['TD']),
            Paragraph("<b>Pranathi Udaya Kumar</b><br/>Co-Founder & Chief Quantitative Officer<br/>SpectraLabs", styles['TD']),
            Paragraph("<b>Dr. Janani T</b><br/>Faculty Technical Mentor<br/>Dept. of IT, NITK Surathkal", styles['TD'])
        ],
        [
            Paragraph("<i>Signature: _______________________</i>", styles['TDMuted']),
            Paragraph("<i>Signature: _______________________</i>", styles['TDMuted']),
            Paragraph("<i>Signature: _______________________</i>", styles['TDMuted'])
        ]
    ]
    sig_table = Table(sig_data, colWidths=[PRINTABLE_WIDTH/3, PRINTABLE_WIDTH/3, PRINTABLE_WIDTH/3])
    sig_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#f8fafc')),
        ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
        ('TOPPADDING', (0,0), (-1,-1), 6),
        ('BOTTOMPADDING', (0,0), (-1,-1), 6),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
        ('RIGHTPADDING', (0,0), (-1,-1), 8),
    ]))
    f.append(sig_table)
    
    print(f"Building relaxed publication-grade Unified Master Plan PDF: {output_pdf}...")
    doc.build(f, canvasmaker=NumberedCanvas)
    print(f"Successfully generated {output_pdf} ({os.path.getsize(output_pdf)} bytes)")
    
    # Sync to user reference directory in /Users/amoghrgowda/Documents/SL/Roadmaps
    sl_roadmap = "/Users/amoghrgowda/Documents/SL/Roadmaps/Startup Master Build Plan.pdf"
    if os.path.exists(os.path.dirname(sl_roadmap)):
        shutil.copyfile(output_pdf, sl_roadmap)
        print(f"Synced to {sl_roadmap}")

if __name__ == '__main__':
    generate_pdf()
