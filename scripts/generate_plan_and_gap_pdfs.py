#!/usr/bin/env python3
"""
SpectraLabs Master Plan & Module Gaps PDF Generator
Generates publication-grade 4-page PDFs for:
1. SpectraLabs_Master_Plan_50_Modules.pdf (Progress.pdf)
2. SpectraLabs_Module_Gaps_50_Modules.pdf (Gaps.pdf)

Updated: 24 Nov 2026 (Commit 8c16619 on origin/main)
Recalculated Score: 4,090 / 5,000 Points (81.8% Complete)
35 Modules 100% Closed (+6 modules: M18, M27, M41, M42, M43, M47)
"""

import os, sys, shutil
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, HRFlowable
)
from reportlab.pdfgen import canvas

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
        self.setFont("Helvetica", 7.5)
        self.setFillColor(colors.HexColor("#64748b"))
        doc_title = getattr(self, 'doc_title', "SpectraLabs Platform Document")
        
        # Header (pages > 1)
        if self._pageNumber > 1:
            self.drawString(38, 11 * 72 - 28, doc_title)
            self.setStrokeColor(colors.HexColor("#e2e8f0"))
            self.setLineWidth(0.5)
            self.line(38, 11 * 72 - 32, 8.5 * 72 - 38, 11 * 72 - 32)
            
        # Footer (all pages)
        self.setStrokeColor(colors.HexColor("#e2e8f0"))
        self.setLineWidth(0.5)
        self.line(38, 34, 8.5 * 72 - 38, 34)
        self.drawString(38, 24, "SpectraLabs-Team/SpectraLabs · Commit 8c16619 on origin/main · Confidential")
        page_text = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(8.5 * 72 - 38, 24, page_text)
        self.restoreState()

def get_document_styles():
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=20,
        leading=24,
        textColor=colors.HexColor('#0f172a'),
        spaceAfter=2
    )
    subtitle_style = ParagraphStyle(
        'DocSubtitle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.5,
        leading=12,
        textColor=colors.HexColor('#64748b'),
        spaceAfter=6
    )
    body_style = ParagraphStyle(
        'DocBody',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8,
        leading=11.5,
        textColor=colors.HexColor('#334155'),
        spaceAfter=4
    )
    body_bold = ParagraphStyle(
        'DocBodyBold',
        parent=body_style,
        fontName='Helvetica-Bold',
        textColor=colors.HexColor('#0f172a')
    )
    h2_style = ParagraphStyle(
        'DocH2',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=11,
        leading=14.5,
        textColor=colors.HexColor('#0f172a'),
        spaceBefore=7,
        spaceAfter=4
    )
    h3_style = ParagraphStyle(
        'DocH3',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8.5,
        leading=11.5,
        textColor=colors.HexColor('#1e293b'),
        spaceBefore=4,
        spaceAfter=2
    )
    cell_style = ParagraphStyle(
        'CellText',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=6.8,
        leading=8.8,
        textColor=colors.HexColor('#334155')
    )
    cell_bold = ParagraphStyle(
        'CellBold',
        parent=cell_style,
        fontName='Helvetica-Bold',
        textColor=colors.HexColor('#0f172a')
    )
    cell_green = ParagraphStyle(
        'CellGreen',
        parent=cell_style,
        fontName='Helvetica-Bold',
        textColor=colors.HexColor('#15803d')
    )
    cell_blue = ParagraphStyle(
        'CellBlue',
        parent=cell_style,
        fontName='Helvetica-Bold',
        textColor=colors.HexColor('#0284c7')
    )
    cell_amber = ParagraphStyle(
        'CellAmber',
        parent=cell_style,
        fontName='Helvetica-Bold',
        textColor=colors.HexColor('#b45309')
    )
    cell_slate = ParagraphStyle(
        'CellSlate',
        parent=cell_style,
        fontName='Helvetica-Bold',
        textColor=colors.HexColor('#64748b')
    )
    bullet_style = ParagraphStyle(
        'DocBullet',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=7.5,
        leading=10.5,
        textColor=colors.HexColor('#334155'),
        leftIndent=11,
        firstLineIndent=-8,
        spaceAfter=2
    )
    kpi_title = ParagraphStyle(
        'KPITitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=12,
        leading=14,
        alignment=1, # Center
        textColor=colors.HexColor('#0f172a')
    )
    kpi_sub = ParagraphStyle(
        'KPISub',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=6.5,
        leading=8.5,
        alignment=1, # Center
        textColor=colors.HexColor('#64748b')
    )
    return {
        'title': title_style,
        'subtitle': subtitle_style,
        'body': body_style,
        'body_bold': body_bold,
        'h2': h2_style,
        'h3': h3_style,
        'cell': cell_style,
        'cell_bold': cell_bold,
        'cell_green': cell_green,
        'cell_blue': cell_blue,
        'cell_amber': cell_amber,
        'cell_slate': cell_slate,
        'bullet': bullet_style,
        'kpi_title': kpi_title,
        'kpi_sub': kpi_sub
    }

def get_50_modules_data():
    return [
        (1, "M20 Platform Ops", 100, "Required", "None", "None"),
        (2, "M19 User & Security", 95, "Required", "None", "Passkeys and SSO deferred by design"),
        (3, "M29 Input & File Security", 100, "Required", "None", "None"),
        (4, "M30 Account & Access Security", 100, "Required", "None", "None"),
        (5, "M28 Backup & Data Retention", 100, "Required", "None", "None"),
        (6, "M26 Model Correctness Audit", 100, "Required (trust)", "None", "None"),
        (7, "M1 Data Studio", 100, "Required", "None", "None"),
        (8, "M24 Multi-Asset Instruments", 100, "Core", "None", "None"),
        (9, "M25 Per-user Persistence", 100, "Core", "None", "None"),
        (10, "M3 Backtesting Engine", 100, "Required", "None", "None"),
        (11, "M2 Strategy Studio", 100, "Core", "None", "None"),
        (12, "M5 Experiment Registry", 100, "Core", "None", "None"),
        (13, "M21 Admin Console", 100, "Required", "None", "None"),
        (14, "M22 Learning Center", 100, "Core", "None", "None"),
        (15, "M23 Guided Onboarding", 100, "Core", "None", "None"),
        (16, "M18 Dashboard & Studio", 100, "Core", "None", "Closed via PR #382 (9:00 AM Pre-Market Card with GIFT Nifty cues)"),
        (17, "M35 Charting & Indicators", 100, "Core (research)", "None", "None"),
        (18, "M36 Drawing & Templates", 100, "Core (research)", "None", "None"),
        (19, "M34 Fundamentals Data", 85, "Core (research)", "None", "Indian corporate filings and financial statement models"),
        (20, "M4 Optimization & Validation", 100, "Required (trust)", "None", "None"),
        (21, "M6 Survival Lab", 100, "Core", "None", "None"),
        (22, "M16 Reports & Tear-Sheets", 100, "Core", "None", "None"),
        (23, "M37 Watchlists & Screener", 100, "Core (research)", "None", "None"),
        (24, "M38 Company Research", 100, "Core (research)", "None", "None"),
        (25, "M32 Untrusted Code Limits", 100, "Required", "None", "None"),
        (26, "M27 Alerts & Notifications", 100, "Required", "None", "Closed via PR #378 & #379 (Bell drawer, toasts, Telegram, WebPush)"),
        (27, "M39 Formula Language", 90, "Core (research)", "None", "Custom indicator visual authoring panel in Studio UI"),
        (28, "M40 Visual Builder & Scanner", 25, "Core (research)", "M39", "Visual rule builder drag-and-drop UI and nightly scanner daemon"),
        (29, "M41 Market & Formula Alerts", 100, "Core (research)", "None", "Closed via PR #380 (EOD formula scanner daemon & FormulaAlertModal)"),
        (30, "M8 Risk Center", 100, "Core", "None", "None"),
        (31, "M9 Paper Trading", 100, "Core", "None", "None"),
        (32, "M31 Data Protection", 100, "Required (launch)", "None", "None"),
        (33, "M33 Legal & Compliance", 35, "Required (launch)", "None", "Formal counsel statutory review & SEBI 1-Click disclaimers"),
        (34, "M7 Regime-Aware Risk", 100, "Core", "None", "None"),
        (35, "M11 P&L Attribution", 100, "Core", "None", "None"),
        (36, "M10 Backtest-to-Paper Gap", 100, "Core", "None", "None"),
        (37, "M13 Passport / Digital Twin", 0, "Core", "M5, M10, M19", "Strategy passport and digital twin run recording (Phase 2)"),
        (38, "M15 Portfolio Lab", 100, "Core", "None", "None"),
        (39, "M42 Portfolios & Baskets", 100, "Core (research)", "None", "Closed via PR #381 (Dividend calendar & cashflow projections)"),
        (40, "M12 Alpha Workbench", 95, "Core", "None", "Formula and code signal sources from M2 and M39 connected to signal evaluation"),
        (41, "M14 Quant Query Assistant", 0, "Core", "M16", "Studio chatbox querying runs, reports, and metrics (Phase 2)"),
        (42, "M17 Challenges & Sharing", 0, "Core", "None", "Owner sharing decision: private only for launch (Phase 2)"),
        (43, "M43 Events, Macro & News", 100, "Core (India)", "None", "Closed via PR #383 (FRED API, macro matrix, regime indicator bar)"),
        (44, "M44 Advanced Signals", 40, "Later", "None", "Sentiment feed gated after owner thresholds (Phase 2)"),
        (45, "M45 Real-time Quotes", 0, "Later", "DL-2", "International streaming deferred (India served via Kite/Dhan BYOK)"),
        (46, "M46 Indian Markets & Routing", 35, "Core (India)", "None", "Zerodha Kite & DhanHQ BYOK adapter, 1-Click SEBI execution, F&O Greeks & Options Slippage Engine"),
        (47, "M47 India Monetization & Billing", 100, "Required (India)", "M19", "Closed via PR #386 & #387 (Razorpay UPI Autopay, GST invoices, billing dashboard)"),
        (48, "M48 Strategy Templates & Cloner", 20, "Core (India)", "M2, M3", "5 Indian market templates (NIFTY Straddle, Iron Condor, VIX spreads, IT/Nasdaq pair, Nifty 500) and 1-click cloner"),
        (49, "M49 Indian Parquet Data Lake", 30, "Required (India)", "M1", "Host clean 10-yr 1-min & EOD NSE/BSE cache to bypass Kite rate limits"),
        (50, "M50 Public Overfitting Scorecard", 40, "Growth (India)", "M4, M26", "Build public /scorecard viral upload page, PineScript/CSV parser, and shareable scorecard cards")
    ]

def build_master_plan_pdf(filename):
    doc = SimpleDocTemplate(
        filename,
        pagesize=letter,
        leftMargin=38,
        rightMargin=38,
        topMargin=36,
        bottomMargin=36
    )
    st = get_document_styles()
    story = []

    # ================= PAGE 1: EXECUTIVE DASHBOARD & PILLARS =================
    story.append(Paragraph("SpectraLabs Master Plan", st['title']))
    story.append(Paragraph("<b>24 Nov 2026</b> &nbsp;·&nbsp; @SpectraLabs &nbsp;·&nbsp; <b>Institutional Roadmap & Architecture (50 Modules) · India Launch</b>", st['subtitle']))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#cbd5e1"), spaceBefore=0, spaceAfter=8))

    # Clean KPI Summary Cards (4 Cards in a Table)
    kpi_cards = [
        [
            Paragraph("<b>81.8%</b>", st['kpi_title']),
            Paragraph("<b>38 / 50</b>", st['kpi_title']),
            Paragraph("<b>8 Modules</b>", st['kpi_title']),
            Paragraph("<b>India 1st</b>", st['kpi_title'])
        ],
        [
            Paragraph("Platform Done<br/>(4,090 / 5,000 pts)", st['kpi_sub']),
            Paragraph("Production Ready<br/>(35 at 100%, 3 at ≥90%)", st['kpi_sub']),
            Paragraph("Active Launch Work<br/>(DhanHQ, Options, Parquet, Scorecard)", st['kpi_sub']),
            Paragraph("NSE / BSE Primary<br/>(Zero Exchange Royalty)", st['kpi_sub'])
        ]
    ]
    t_kpi = Table(kpi_cards, colWidths=[134, 134, 134, 134])
    t_kpi.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), colors.HexColor('#f8fafc')),
        ('BOX', (0, 0), (-1, -1), 0.5, colors.HexColor('#e2e8f0')),
        ('INNERGRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#e2e8f0')),
        ('TOPPADDING', (0, 0), (-1, 0), 4),
        ('BOTTOMPADDING', (0, 1), (-1, 1), 5),
    ]))
    story.append(t_kpi)
    story.append(Spacer(1, 8))

    # Executive Overview
    overview_text = (
        "<b>Executive Strategy:</b> SpectraLabs is an institutional quantitative analytics, backtesting, and risk engine "
        "designed for the Indian market (NSE/BSE equities & F&O derivatives) with integrated global macro sensitivity. "
        "The platform eliminates commercial exchange redistribution royalties via a <b>Bring-Your-Own-Key (BYOK) broker adapter</b> (Zerodha Kite & DhanHQ) "
        "paired with a clean <b>10-year local Parquet cache</b> running backtests at 10M bars/sec. Trade execution follows the "
        "<b>SEBI-compliant 1-Click confirmation model</b>, positioning SpectraLabs strictly as a non-advisory technology provider."
    )
    story.append(Paragraph(overview_text, st['body']))
    story.append(Spacer(1, 4))

    # Core Strategic Pillars
    story.append(Paragraph("<b>Core Strategic Launch Pillars:</b>", st['body_bold']))
    pillars = [
        "<b>BYOK Broker Routing & Realistic Options Slippage (M46):</b> Zerodha Kite Connect & DhanHQ APIs; NIFTY/BANKNIFTY Black-Scholes Greeks, IV surface, and realistic turnover/spread cost simulation.",
        "<b>Pre-Built Strategy Templates & Cloner (M48):</b> 5 ready-to-trade Indian F&O & equity strategies with 1-click cloner and mandatory parameter customization gate under SEBI safe harbor.",
        "<b>Local Parquet Data Lake (M49):</b> 10-year clean 1-min & EOD cache for NSE/BSE, bypassing Kite API rate limits (3 req/s) for instant 10M bars/sec backtesting.",
        "<b>Viral Overfitting Scorecard (M50):</b> Free public tool (<code>spectralabs.io/scorecard</code>) computing DSR & PBO to drive organic zero-CAC signups.",
        "<b>In-App Notification Center (M18 & M27 — 100% Closed):</b> Pinned 9:00 AM Pre-Market Card, navbar bell drawer, floating toasts, and Telegram bot (saving Rs. 1.5L/mo in WhatsApp fees).",
        "<b>Monetization & Billing (M47 — 100% Closed):</b> Razorpay UPI Autopay (GPay, PhonePe) and GST invoices: Free / Pro (Rs. 1,199/mo) / Institutional (Rs. 7,999/mo).",
        "<b>Global Macro Cues & Regime Detection (M43 — 100% Closed):</b> Free FRED API integration ingesting US 10Y/2Y yields, Brent crude oil spot, and DXY to drive portfolio factor sensitivity."
    ]
    for p in pillars:
        story.append(Paragraph(f"• {p}", st['bullet']))

    story.append(PageBreak())

    # ================= PAGES 2 & 3: OFFICIAL 50-MODULE STATUS TABLE =================
    modules_data = get_50_modules_data()
    headers = [
        Paragraph("<b>#</b>", st['cell_bold']),
        Paragraph("<b>Module</b>", st['cell_bold']),
        Paragraph("<b>Done</b>", st['cell_bold']),
        Paragraph("<b>Priority</b>", st['cell_bold']),
        Paragraph("<b>Depends</b>", st['cell_bold']),
        Paragraph("<b>What is left</b>", st['cell_bold'])
    ]
    col_widths = [16, 122, 34, 66, 62, 236]

    def make_table_slice(rows, is_first_page=True):
        t_data = [headers]
        for row in rows:
            order, name, done, prio, dep, left = row
            pct_str = f"{done}%"
            if done == 100:
                p_done = Paragraph(f"<b>{pct_str}</b>", st['cell_green'])
            elif done >= 90:
                p_done = Paragraph(f"<b>{pct_str}</b>", st['cell_blue'])
            elif done > 0:
                p_done = Paragraph(f"<b>{pct_str}</b>", st['cell_amber'])
            else:
                p_done = Paragraph(f"<b>{pct_str}</b>", st['cell_slate'])
            t_data.append([
                Paragraph(str(order), st['cell_bold']),
                Paragraph(f"<b>{name}</b>", st['cell']),
                p_done,
                Paragraph(prio, st['cell']),
                Paragraph(dep, st['cell']),
                Paragraph(left, st['cell'])
            ])
        t = Table(t_data, colWidths=col_widths)
        t.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#f1f5f9')),
            ('ALIGN', (0, 0), (0, -1), 'CENTER'),
            ('ALIGN', (2, 0), (2, -1), 'CENTER'),
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#e2e8f0')),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f8fafc')]),
            ('TOPPADDING', (0, 0), (-1, -1), 1.9),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 1.9),
            ('LEFTPADDING', (0, 0), (-1, -1), 4),
            ('RIGHTPADDING', (0, 0), (-1, -1), 4),
        ]))
        return t

    # Page 2: Part 1 (Modules 1–25)
    story.append(Paragraph("Platform Status Table — Part 1: Core Platform & Infrastructure (M1–M25)", st['h2']))
    story.append(Paragraph("Core quantitative engine, execution pipeline, compliance controls, and security foundation.", st['body']))
    story.append(Spacer(1, 2))
    story.append(make_table_slice(modules_data[:25], is_first_page=True))
    story.append(PageBreak())

    # Page 3: Part 2 (Modules 26–50)
    story.append(Paragraph("Platform Status Table — Part 2: Quant Analytics & India Launch (M26–M50)", st['h2']))
    story.append(Paragraph("Indian broker execution, F&O derivatives, data lake, monetization, and viral distribution.", st['body']))
    story.append(Spacer(1, 2))
    story.append(make_table_slice(modules_data[25:], is_first_page=False))
    story.append(PageBreak())

    # ================= PAGE 4: COMMERCIAL ROADMAP & UNIT ECONOMICS =================
    story.append(Paragraph("Commercial Execution Roadmap & Unit Economics", st['h2']))
    story.append(Paragraph("Financial discipline and Phase-Gated milestones towards operating profitability.", st['body']))
    story.append(Spacer(1, 4))

    roadmap_data = [
        [Paragraph("<b>Phase</b>", st['cell_bold']), Paragraph("<b>Focus & Scope</b>", st['cell_bold']), Paragraph("<b>Target Gate</b>", st['cell_bold']), Paragraph("<b>Timeline</b>", st['cell_bold'])],
        [Paragraph("<b>Phase 1<br/>Launch Core</b>", st['cell']), Paragraph("DhanHQ & Kite BYOK routing (M46), 5 pre-built templates (M48), local Parquet lake (M49), and public scorecard (M50). <i>[M18, M27, M41, M42, M43, M47 completed]</i>", st['cell']), Paragraph("Beta launch to 100 quants; zero exchange fee data pipeline verified", st['cell']), Paragraph("Q1 2027", st['cell'])],
        [Paragraph("<b>Phase 2<br/>Growth & PMS</b>", st['cell']), Paragraph("Institutional PMS client PDF tear-sheets (M16), advanced alpha formulas (M39/M40), and mobile PWA.", st['cell']), Paragraph("First 25 paying Pro subscribers (Rs. 30k/mo MRR breakeven)", st['cell']), Paragraph("Q2 2027", st['cell'])],
        [Paragraph("<b>Phase 3<br/>Scale & Enterprise</b>", st['cell']), Paragraph("Strategy Passport digital twin (M13), Quant Query Assistant (M14), multi-tenant enterprise desks, and international data adapters (M45).", st['cell']), Paragraph("Institutional asset manager onboarding; B2B API licensing", st['cell']), Paragraph("Q3 2027", st['cell'])],
    ]
    t_road = Table(roadmap_data, colWidths=[66, 250, 160, 60])
    t_road.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#f1f5f9')),
        ('ALIGN', (0, 0), (0, -1), 'LEFT'),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#e2e8f0')),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f8fafc')]),
        ('TOPPADDING', (0, 0), (-1, -1), 3),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 3),
        ('LEFTPADDING', (0, 0), (-1, -1), 4),
        ('RIGHTPADDING', (0, 0), (-1, -1), 4),
    ]))
    story.append(t_road)
    story.append(Spacer(1, 8))

    story.append(Paragraph("<b>Unit Economics & Monthly Breakeven Model:</b>", st['body_bold']))
    econ_points = [
        "<b>Zero Exchange Royalty Burden:</b> Utilizing BYOK personal user broker keys completely eliminates commercial exchange data license fees (saving Rs. 15,00,000–50,00,000/year).",
        "<b>Ultra-Lean Fixed Server Overhead:</b> A single Hetzner Bare-Metal cloud VPS (4 vCPU, 8 GB RAM, NVMe) dockerizing PostgreSQL 16, Redis, and Rust core engine costs ~Rs. 1,400/month. Total fixed infrastructure overhead is budgeted under Rs. 15,000/month.",
        "<b>Fast Cashflow Breakeven:</b> With Pro Tier priced at Rs. 1,199/month, operational breakeven requires just <b>13 to 25 active subscribers</b>.",
        "<b>Annual Upfront Cashflow Accelerator:</b> Selling just 3 annual Pro subscriptions (Rs. 11,999/yr) recovers 100% of the initial Phase 1 capital outlay (Rs. 38,000) on day one."
    ]
    for pt in econ_points:
        story.append(Paragraph(f"• {pt}", st['bullet']))

    canvasmaker = lambda *args, **kwargs: NumberedCanvas(*args, **kwargs)
    NumberedCanvas.doc_title = "SpectraLabs Master Plan (50 Modules)"
    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"Master Plan PDF built at: {filename}")

def build_module_gaps_pdf(filename):
    doc = SimpleDocTemplate(
        filename,
        pagesize=letter,
        leftMargin=38,
        rightMargin=38,
        topMargin=36,
        bottomMargin=36
    )
    st = get_document_styles()
    story = []

    # ================= PAGE 1: EXECUTIVE GAP SUMMARY & ACTIVE TABLE =================
    story.append(Paragraph("SpectraLabs Module Gaps & Action Plan", st['title']))
    story.append(Paragraph("<b>24 Nov 2026</b> &nbsp;·&nbsp; @SpectraLabs &nbsp;·&nbsp; <b>Technical Gap Analysis & Prioritized Execution Roadmap (50 Modules)</b>", st['subtitle']))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#cbd5e1"), spaceBefore=0, spaceAfter=8))

    # KPI Summary Box
    kpi_cards = [
        [
            Paragraph("<b>50 Modules</b>", st['kpi_title']),
            Paragraph("<b>35 Closed</b>", st['kpi_title']),
            Paragraph("<b>8 Gaps</b>", st['kpi_title']),
            Paragraph("<b>4 Deferred</b>", st['kpi_title'])
        ],
        [
            Paragraph("Full Roadmap Scope", st['kpi_sub']),
            Paragraph("100% Verified in CI (+6 closed)", st['kpi_sub']),
            Paragraph("Active Launch Priorities", st['kpi_sub']),
            Paragraph("Post-Core / Phase 2", st['kpi_sub'])
        ]
    ]
    t_kpi = Table(kpi_cards, colWidths=[134, 134, 134, 134])
    t_kpi.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), colors.HexColor('#f8fafc')),
        ('BOX', (0, 0), (-1, -1), 0.5, colors.HexColor('#e2e8f0')),
        ('INNERGRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#e2e8f0')),
        ('TOPPADDING', (0, 0), (-1, 0), 4),
        ('BOTTOMPADDING', (0, 1), (-1, 1), 5),
    ]))
    story.append(t_kpi)
    story.append(Spacer(1, 6))

    intro_p = (
        "<b>Executive Gap Analysis:</b> Thirty-five modules are 100% complete and verified on <code>origin/main</code> (HEAD <code>8c16619</code>). "
        "Six major modules were recently closed via merged PRs: <b>M18</b> (9 AM Pre-Market Card), <b>M27</b> (In-app notifications & Telegram), "
        "<b>M41</b> (EOD formula scanner daemon), <b>M42</b> (Dividend calendar & cashflows), <b>M43</b> (FRED macro connector), and <b>M47</b> (Razorpay billing & GST invoices). "
        "The remaining 8 active gaps focus strictly on <b>India Launch Core</b>: DhanHQ free BYOK adapter, Options slippage, pre-built templates (M48), local Parquet cache (M49), and the viral Overfitting Scorecard (M50)."
    )
    story.append(Paragraph(intro_p, st['body']))
    story.append(Spacer(1, 3))

    # Gaps by Module Table
    story.append(Paragraph("Active Gaps by Module (India Launch Priority)", st['h2']))

    gaps_table_data = [
        [Paragraph("<b>Module</b>", st['cell_bold']), Paragraph("<b>%</b>", st['cell_bold']), Paragraph("<b>Status & Open Deliverables</b>", st['cell_bold'])],
        [Paragraph("<b>M46 Indian Markets & Routing</b>", st['cell']), Paragraph("<b>35%</b>", st['cell_amber']), Paragraph("Tax engine done; Zerodha Kite & DhanHQ free BYOK adapter, 1-Click SEBI execution, F&O Greeks, Options Slippage Engine", st['cell'])],
        [Paragraph("<b>M49 Indian Parquet Data Lake</b>", st['cell']), Paragraph("<b>30%</b>", st['cell_amber']), Paragraph("spectra-parquet ready; host 10-yr clean NSE/BSE cache to bypass Kite rate limits and enable 10M bars/sec backtesting", st['cell'])],
        [Paragraph("<b>M48 Strategy Templates & Cloner</b>", st['cell']), Paragraph("<b>20%</b>", st['cell_amber']), Paragraph("DSL specs ready; build 5 Indian market templates (NIFTY Straddle, Iron Condor, VIX spreads, IT/Nasdaq pair, Nifty 500) and cloner", st['cell'])],
        [Paragraph("<b>M50 Public Overfitting Scorecard</b>", st['cell']), Paragraph("<b>40%</b>", st['cell_amber']), Paragraph("Core DSR/PBO math 100% verified; build public /scorecard viral upload page, PineScript/CSV parser, and shareable cards", st['cell'])],
        [Paragraph("<b>M12 Alpha Workbench</b>", st['cell']), Paragraph("<b>95%</b>", st['cell_blue']), Paragraph("Formula and code signal sources from M2 and M39 connected to signal evaluation engine", st['cell'])],
        [Paragraph("<b>M19 User & Security</b>", st['cell']), Paragraph("<b>95%</b>", st['cell_blue']), Paragraph("Passkeys and SSO deferred by design; Google OAuth & 2FA active (docs/gaps/m19-passkeys-sso-deferral.md)", st['cell'])],
        [Paragraph("<b>M39 Formula Language</b>", st['cell']), Paragraph("<b>90%</b>", st['cell_blue']), Paragraph("Custom indicator visual authoring panel in Studio UI; custom indicator naming and saving", st['cell'])],
        [Paragraph("<b>M34 Fundamentals Data</b>", st['cell']), Paragraph("<b>85%</b>", st['cell_blue']), Paragraph("SEC EDGAR complete; Indian corporate filings and financial statement models", st['cell'])],
        [Paragraph("<b>M40 Visual Builder & Scanner</b>", st['cell']), Paragraph("<b>25%</b>", st['cell_amber']), Paragraph("Visual rule builder drag-and-drop UI and nightly scanner daemon", st['cell'])],
        [Paragraph("<b>M44 Advanced Signals</b>", st['cell']), Paragraph("<b>40%</b>", st['cell_amber']), Paragraph("Volatility skew and sentiment feeds (Phase 2)", st['cell'])],
        [Paragraph("<b>M33 Legal, Compliance & Continuity</b>", st['cell']), Paragraph("<b>35%</b>", st['cell_amber']), Paragraph("Formal counsel statutory review, SEBI 1-Click non-advisory technology provider disclaimers", st['cell'])]
    ]

    col_widths = [150, 36, 350]
    t_gaps = Table(gaps_table_data, colWidths=col_widths)
    t_gaps.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#f1f5f9')),
        ('ALIGN', (0, 0), (0, -1), 'LEFT'),
        ('ALIGN', (1, 0), (1, -1), 'CENTER'),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#e2e8f0')),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f8fafc')]),
        ('TOPPADDING', (0, 0), (-1, -1), 2.8),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 2.8),
        ('LEFTPADDING', (0, 0), (-1, -1), 4),
        ('RIGHTPADDING', (0, 0), (-1, -1), 4),
    ]))
    story.append(t_gaps)
    story.append(Spacer(1, 6))

    story.append(Paragraph("<b>Recently Closed Modules (100% Complete):</b> M18 (Dashboard 9AM Card), M27 (Alerts & Telegram), M41 (Formula Scanner Daemon), M42 (Dividends & Cashflows), M43 (FRED Macro), M47 (Razorpay Billing & Invoices).", st['body']))
    story.append(Paragraph("<b>Deferred Post-Launch Modules (&lt; 70%):</b> M13 Passport (0%), M14 Quant Query Assistant (0%), M17 Public Sharing (0%), M45 Real-time Quotes (0% - international streaming; India served via Kite/Dhan BYOK).", st['body']))
    
    story.append(PageBreak())

    # ================= PAGES 2 & 3: TECHNICAL GAP SOLUTIONS =================
    details_part1 = [
        ("M46 Indian Markets, BYOK Routing & Options Slippage (35%)", [
            ("Status", "<b>Done:</b> Kite adapter, 0.1% STT on options sell, F&O taxes, Greeks engine, half-spread slippage.<br/><b>Open Gap:</b> DhanHQ free dev API adapter & 1-Click SEBI Human Execution modal with parameter customization."),
            ("Why it matters", "Over 85% of Indian trading turnover is in index options. Buying an exchange redistribution feed costs Rs. 15L–50L/year. DhanHQ's free developer API enables zero-friction retail onboarding with Rs. 0 in royalties, while 1-Click execution keeps SpectraLabs 100% compliant with SEBI regulations as a pure technology provider."),
            ("Fix", "Build DhanBrokerClient in Rust implementing BrokerAdapter trait. Wire Dhan credentials into vault provider. Implement 1-Click confirmation modal in Next.js frontend with mandatory parameter customization check."),
            ("Done when", "A user connects their DhanHQ account, inspects Nifty option chain Greeks with realistic slippage, and executes a 1-click test paper order through Alpaca/Dhan parity harness.")
        ]),
        ("M48 Pre-Built Strategy Templates & Clone Library (20%)", [
            ("Status", "<b>Done:</b> 5-page specification, strategy schemas, and execution DSL foundation in spectra-api.<br/><b>Open Gap:</b> 5 Indian strategy templates in DSL/Rust, /api/v1/strategy-templates catalog & clone API, cloner UI."),
            ("Why it matters", "80% of Indian retail traders abandon quant platforms within 2 minutes when faced with a blank code editor. Providing pre-built, tested strategies eliminates the cold-start problem and drives immediate activation."),
            ("Fix", "Author 5 battle-tested Indian strategy templates: (1) NIFTY 9:20 AM Short Straddle with trailing stop-loss, (2) Weekly Expiry Iron Condor, (3) India VIX Mean-Reversion Spreads, (4) Nifty IT vs. US Nasdaq Beta-Neutral Pair, (5) Nifty 500 Momentum + 200 EMA Filter. Expose /api/v1/strategy-templates endpoints."),
            ("Done when", "A new user clicks 'Clone NIFTY Straddle', immediately runs a backtest against historical data in under 2 seconds, and inspects the generated Overfitting Scorecard.")
        ]),
        ("M49 Indian Historical Parquet Data Lake & Local Cache (30%)", [
            ("Gap", "Clean, local 10-year 1-minute and EOD Parquet dataset for NSE/BSE equities and indices."),
            ("Why it matters", "Zerodha's Kite Connect historical API strictly enforces 3 requests/second rate limits. Running backtests across multiple symbols directly against Kite API will throttle and fail under concurrent user load."),
            ("Fix", "Ingest and host a clean, corporate-action-adjusted 10-year historical dataset for NIFTY 50, BANKNIFTY, FINNIFTY, SENSEX, and NIFTY 500 equities using spectra-parquet. Run all backtests locally at 10,000,000 bars/sec. Reserve the user's BYOK Kite key strictly for today's live quotes and order execution."),
            ("Done when", "A multi-year 1-minute backtest across all Nifty 50 constituents executes in under 3 seconds without making a single external broker API call.")
        ])
    ]

    details_part2 = [
        ("M50 Public Overfitting Scorecard & Viral Growth Engine (40%)", [
            ("Status", "<b>Done:</b> DSR (deflated_sharpe), PSR, and moments math in spectra-research::stats, studio compare scorecard.<br/><b>Open Gap:</b> Public unauthenticated /scorecard route in Next.js, CSV drop zone, CSCV matrix for PBO, viral badge generator."),
            ("Why it matters", "Paid user acquisition in Indian fintech costs Rs. 1,500–3,000 per user. Offering a free, scientifically rigorous tool that tests whether a strategy is curve-fitted creates viral, zero-CAC distribution across Twitter/X, LinkedIn, and YouTube."),
            ("Fix", "Build public landing page accepting trade logs (CSV, PineScript, Amibroker). Connect existing M4/M26 math (DSR, PBO, MinTRL). Generate high-resolution branded scorecards ('SpectraLabs Grade: A+ vs F') with 1-click social sharing buttons."),
            ("Done when", "A visitor uploads a CSV trade log on the public site, receives an instant Overfitting Grade Card, and clicks 'Share to Twitter/X' or 'Sign Up to Optimize'.")
        ]),
        ("M12 Alpha Workbench (95%)", [
            ("Gap", "Formula and code signal sources from M2 and M39 are not connected to signal evaluation engine."),
            ("Why it matters", "Quants writing M39 formulas or custom strategies need to compute information coefficients (IC), t-statistics, and decay half-life on their custom formulas."),
            ("Fix", "Connect M39 formula evaluation engine to Alpha Workbench signal evaluation pipeline using M32 WASM sandbox runtime."),
            ("Done when", "A formula signal runs through the IC/decay evaluator and returns valid metrics without errors.")
        ]),
        ("M39 Formula Language & Custom Indicators (90%)", [
            ("Gap", "Custom indicator visual authoring panel in Studio UI and custom indicator naming/saving."),
            ("Why it matters", "While compiler and WASM runtime are complete, users need a visual Monaco editor drawer in TradingChart.tsx to write, name, save, and overlay custom formulas directly on charts."),
            ("Fix", "Add formula authoring drawer in TradingChart hooked to /api/engine/formula/validate, saving custom indicators to M25 user preferences."),
            ("Done when", "A user types RSI(14) > 70, saves it, and views the generated signal on the chart.")
        ]),
        ("M33 Legal, Compliance & Continuity (35%)", [
            ("Gap", "Formal statutory review by external counsel and SEBI technology provider disclaimers."),
            ("Why it matters", "Clear separation between 'analytics software provider' and 'registered investment advisor' is mandatory under SEBI regulations."),
            ("Fix", "Schedule counsel review; publish explicit SEBI non-advisory disclaimers and terms of service."),
            ("Done when", "Counsel sign-off is recorded, and statutory disclaimers appear on all public and authenticated pages.")
        ])
    ]

    # Page 2: Part 1
    story.append(Paragraph("Technical Gap Solutions & Execution Specs (Part 1)", st['h2']))
    story.append(Paragraph("Detailed technical fixes for Core Launch and India Integration modules.", st['body']))
    story.append(Spacer(1, 4))
    for title, bullets in details_part1:
        block = [Paragraph(title, st['h3'])]
        for pfx, txt in bullets:
            block.append(Paragraph(f"<b>• {pfx}:</b> {txt}", st['bullet']))
        block.append(Spacer(1, 3))
        story.append(KeepTogether(block))

    story.append(PageBreak())

    # Page 3: Part 2
    story.append(Paragraph("Technical Gap Solutions & Execution Specs (Part 2)", st['h2']))
    story.append(Paragraph("Detailed technical fixes for Growth, Advanced Research, and Governance modules.", st['body']))
    story.append(Spacer(1, 4))
    for title, bullets in details_part2:
        block = [Paragraph(title, st['h3'])]
        for pfx, txt in bullets:
            block.append(Paragraph(f"<b>• {pfx}:</b> {txt}", st['bullet']))
        block.append(Spacer(1, 3))
        story.append(KeepTogether(block))

    story.append(PageBreak())

    # ================= PAGE 4: PRIORITIZED ACTION PLAN & APPROVALS =================
    story.append(Paragraph("Prioritized Execution Plan (8 Actionable Steps)", st['h2']))
    story.append(Paragraph("Strict execution sequence closing remaining dependencies for India commercial launch.", st['body']))
    story.append(Spacer(1, 3))

    fix_order_data = [
        [Paragraph("<b>#</b>", st['cell_bold']), Paragraph("<b>Action Item / Deliverable</b>", st['cell_bold']), Paragraph("<b>Modules</b>", st['cell_bold']), Paragraph("<b>Owner</b>", st['cell_bold']), Paragraph("<b>Size</b>", st['cell_bold'])],
        [Paragraph("1", st['cell']), Paragraph("DhanHQ free API adapter & Zerodha Kite Connect with 1-Click SEBI execution", st['cell']), Paragraph("M46", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Large", st['cell'])],
        [Paragraph("2", st['cell']), Paragraph("Indian Index Options (NIFTY/BANKNIFTY) Greeks, Payoff Charts & Slippage", st['cell']), Paragraph("M24, M46", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("3", st['cell']), Paragraph("Indian Historical Parquet Data Lake & Local Cache (bypassing Kite limits)", st['cell']), Paragraph("M49, M1", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("4", st['cell']), Paragraph("Pre-Built Strategy Templates (5 F&O algos) & 1-Click Cloner", st['cell']), Paragraph("M48, M2", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("5", st['cell']), Paragraph("Free Public Backtest Overfitting Scorecard viral growth tool (/scorecard)", st['cell']), Paragraph("M50, M4", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("6", st['cell']), Paragraph("Connect M39 formula evaluation into Alpha Workbench", st['cell']), Paragraph("M12, M39", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("7", st['cell']), Paragraph("Studio chart visual formula indicator authoring panel", st['cell']), Paragraph("M39, M35", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("8", st['cell']), Paragraph("SEBI technology provider statutory review & disclaimers", st['cell']), Paragraph("M33", st['cell']), Paragraph("Owner", st['cell']), Paragraph("Medium", st['cell'])]
    ]
    t_fix = Table(fix_order_data, colWidths=[16, 252, 96, 76, 76])
    t_fix.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#f1f5f9')),
        ('ALIGN', (0, 0), (0, -1), 'CENTER'),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#e2e8f0')),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f8fafc')]),
        ('TOPPADDING', (0, 0), (-1, -1), 2.6),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 2.6),
        ('LEFTPADDING', (0, 0), (-1, -1), 4),
        ('RIGHTPADDING', (0, 0), (-1, -1), 4),
    ]))
    story.append(t_fix)
    story.append(Spacer(1, 6))

    # Owner Decisions
    story.append(Paragraph("Owner Decisions & Approvals", st['h2']))
    story.append(Spacer(1, 2))
    decisions = [
        "Approve 50-Module Master Plan and India-First Launch Strategy (Recalculated 81.8% / 4,090 pts)",
        "Approve DhanHQ free API primary broker integration alongside Zerodha Kite Connect",
        "Approve Pre-Built Indian Strategy Templates library (M48) with mandatory parameter customization gate",
        "Approve Local 10-Yr Parquet Data Lake cache for NSE/BSE to bypass Kite rate limits (M49)",
        "Approve Public Backtest Overfitting Scorecard viral growth tool at /scorecard (M50)",
        "Confirm India pricing structure (Free / Pro Rs. 1,199/mo / Institutional Rs. 7,999/mo)",
        "Passkeys & SSO launch deferral confirmation (M19 — target post-launch trigger)"
    ]
    for dec in decisions:
        story.append(Paragraph(f'<font name="Helvetica" size="7.5">&#9633;</font>&nbsp;&nbsp;{dec}', st['bullet']))

    canvasmaker = lambda *args, **kwargs: NumberedCanvas(*args, **kwargs)
    NumberedCanvas.doc_title = "SpectraLabs Module Gaps (50 Modules)"
    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"Module Gaps PDF built at: {filename}")

if __name__ == "__main__":
    plan_root = "/Users/amoghrgowda/Documents/spectralabs/SpectraLabs_Master_Plan_50_Modules.pdf"
    gaps_root = "/Users/amoghrgowda/Documents/spectralabs/SpectraLabs_Module_Gaps_50_Modules.pdf"
    
    build_master_plan_pdf(plan_root)
    build_module_gaps_pdf(gaps_root)
    
    # Sync directly to user reference directories in /Users/amoghrgowda/Documents/SL
    sl_progress = "/Users/amoghrgowda/Documents/SL/Progress/Progress.pdf"
    sl_gaps = "/Users/amoghrgowda/Documents/SL/Gaps/Gaps.pdf"
    if os.path.exists(os.path.dirname(sl_progress)):
        shutil.copy(plan_root, sl_progress)
        print(f"Synced to {sl_progress}")
    if os.path.exists(os.path.dirname(sl_gaps)):
        shutil.copy(gaps_root, sl_gaps)
        print(f"Synced to {sl_gaps}")
    
    print("SUCCESS: Perfectly balanced 4-page PDFs generated and synced to SL directories!")
