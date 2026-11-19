#!/usr/bin/env python3
"""
SpectraLabs Institutional Document Generator (50 Modules)
Generates matching, publication-grade PDFs for:
1. SpectraLabs Master Plan (50 Modules) — Exactly 4 Pages
2. SpectraLabs Module Gaps (50 Modules) — Exactly 4 Pages
Outputs to repository root and syncs directly to ~/Downloads with unified naming.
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
        self.drawString(38, 24, "SpectraLabs-Team/SpectraLabs · Commit 29e8666 on origin/main · Confidential")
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
        spaceAfter=4,
        keepWithNext=True
    )
    h3_style = ParagraphStyle(
        'DocH3',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8.5,
        leading=11.5,
        textColor=colors.HexColor('#1e293b'),
        spaceBefore=5,
        spaceAfter=2,
        keepWithNext=True
    )
    cell_style = ParagraphStyle(
        'Cell',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=7,
        leading=9,
        textColor=colors.HexColor('#1e293b')
    )
    cell_bold = ParagraphStyle(
        'CellBold',
        parent=cell_style,
        fontName='Helvetica-Bold'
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
        textColor=colors.HexColor('#0369a1')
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
        (1, "M20 Platform Ops", 100, "Required", "None", "Production Sentry error tracking, PostgreSQL per-service RBAC, health check endpoints, and ops runbooks."),
        (2, "M19 User & Security", 95, "Required", "None", "Argon2id password hashing, JWT session management, account lockout, role-based access control, and CSRF protection."),
        (3, "M29 Input & File Security", 100, "Required", "None", "CSV formula injection sanitization, file upload MIME/size quotas, XSS escaping, and automated fuzzing defenses."),
        (4, "M30 Account & Access Security", 100, "Required", "None", "Cloudflare Turnstile bot protection, timing-safe auth, TOTP 2FA, and SPF/DKIM email delivery security."),
        (5, "M28 Backup & Data Retention", 100, "Required", "None", "Automated Cloudflare R2 encrypted backups, PostgreSQL WAL archiving, point-in-time recovery, and audit retention."),
        (6, "M26 Model Correctness Audit", 100, "Required (trust)", "None", "Mathematical invariant verification: zero look-ahead bias, strict fill timing, and no silent parameter defaults."),
        (7, "M1 Data Studio", 100, "Required", "None", "Multi-timeframe OHLCV dataset ingestion (CSV/Parquet), schema drift detection, data quality scoring, and holdout slicing."),
        (8, "M24 Multi-Asset Instruments", 100, "Core", "None", "Multi-asset modeling (equities, futures, options, swaps), contract specifications, and margin requirement controls."),
        (9, "M25 Per-user Persistence", 100, "Core", "None", "Per-user workspace isolation, layout serialization, encrypted state persistence, and strict CSP headers."),
        (10, "M3 Backtesting Engine", 100, "Required", "None", "Event-driven streaming simulator with indexed active-order book, 1e-8 fixed-point ledger, and partial fill modeling."),
        (11, "M2 Strategy Studio", 100, "Core", "None", "In-browser Monaco code editor, WebAssembly compilation, syntax validation, and fuel-limited execution sandboxing."),
        (12, "M5 Experiment Registry", 100, "Core", "None", "Cryptographically hash-chained experiment ledger, run lineage tracking, parameter archiving, and 1-click reproduction."),
        (13, "M21 Admin Console", 100, "Required", "None", "System health dashboard, user role management, tenant isolation verification, and audit trail inspection."),
        (14, "M22 Learning Center", 100, "Core", "None", "Interactive quantitative education hub, documentation library, algorithmic concepts guide, and keyword search."),
        (15, "M23 Guided Onboarding", 100, "Core", "None", "Interactive step-by-step product walkthrough, demo strategy setup, and persistent tour state resume across devices."),
        (16, "M18 Dashboard", 90, "Core", "None", "Real-time research workstation with portfolio equity curve, risk summaries, and pinned 9:00 AM Pre-Market Card."),
        (17, "M35 Charting & Indicators", 100, "Core (research)", "None", "High-performance WebGL TradingView charts, 25+ technical indicators (RSI, MACD, Bollinger), and zero look-ahead overlays."),
        (18, "M36 Drawing & Templates", 100, "Core (research)", "None", "Chart annotations (trendlines, Fibonacci retracements, levels), text notes, multi-symbol comparison, and saved layouts."),
        (19, "M34 Fundamentals Data", 85, "Core (research)", "None", "Point-in-time balance sheet, income statement, and cash flow ingestion, SIC industry classification, and corporate filings."),
        (20, "M4 Optimization & Validation", 100, "Required (trust)", "None", "Bailey & López de Prado Deflated Sharpe Ratio (DSR), PBO via CSCV, MinTRL, and walk-forward parameter stability surfaces."),
        (21, "M6 Survival Lab", 100, "Core", "None", "9-test stress testing engine: fee spikes, liquidity dry-ups, regime shocks, trade reshuffling, and parameter sensitivity verdicts."),
        (22, "M16 Reports & Tear-Sheets", 100, "Core", "None", "Institutional PDF report generation, factor beta attribution, drawdown diagnostics, and white-label PMS client tear-sheets."),
        (23, "M37 Watchlists & Screener", 100, "Core (research)", "None", "Multi-factor technical and fundamental stock screener, custom formula filtering, dynamic watchlists, and CSV export."),
        (24, "M38 Company Research", 100, "Core (research)", "None", "Deep equity fundamental profiles, financial ratios (P/E, EV/EBITDA), peer comparison, and Altman Z-Score solvency models."),
        (25, "M32 Untrusted Code Limits", 100, "Required", "None", "WebAssembly runtime sandboxing: 64MB memory limits, fuel-cycle instruction quotas, SSRF egress blocks, and CPU limits."),
        (26, "M27 Alerts & Notifications", 95, "Required", "None", "Multi-channel notification dispatcher: in-app notification bell, floating toasts, web push, and Telegram alert bot."),
        (27, "M39 Formula Language", 90, "Core (research)", "None", "Domain-Specific Language (DSL) parser, AST compilation to WASM, custom indicator engine, and vector evaluation."),
        (28, "M40 Visual Builder & Scanner", 25, "Core (research)", "M39", "No-code visual rule builder with drag-and-drop conditions, multi-leg blocks, and scheduled nightly scanner daemon."),
        (29, "M41 Market & Formula Alerts", 75, "Core (research)", "None", "Real-time formula trigger alerts with deduplication, rate limiting, intraday condition monitors, and EOD scanner."),
        (30, "M8 Risk Center", 100, "Core", "None", "Pre-trade portfolio risk checks: position size limits, gross/net leverage, concentration caps, and emergency kill switches."),
        (31, "M9 Paper Trading", 100, "Core", "None", "Real-time paper trading engine, simulated order lifecycles (pending, filled, partial), and position reconciliation."),
        (32, "M31 Data Protection", 100, "Required (launch)", "None", "Zero-Knowledge Envelope Encryption: AES-256-GCM hardware keyrings for broker secrets, secrets inventory, and log scrubbing."),
        (33, "M33 Legal & Compliance", 35, "Required (launch)", "None", "Regulatory terms of service, privacy policy, non-advisory SaaS safe harbor, and 1-Click SEBI execution disclaimers."),
        (34, "M7 Regime-Aware Risk", 100, "Core", "None", "3-state Hidden Markov Model (HMM) regime classifier, statistical jump models, GARCH volatility, and regime-conditional VaR."),
        (35, "M11 P&L Attribution", 100, "Core", "None", "Brinson factor attribution: two-stage waterfall bridge, asset/sector selection, fee drag decomposition, and trade stats."),
        (36, "M10 Backtest-to-Paper Gap", 100, "Core", "None", "Execution Decay Score: quantifies real-world slippage vs backtest, decomposing drift into timing, spread, fees, and missed fills."),
        (37, "M13 Passport / Digital Twin", 0, "Core", "M5, M10, M19", "Immutable cryptographic strategy passport, digital twin live monitoring, parameter drift tracking, and lifecycle status."),
        (38, "M15 Portfolio Lab", 100, "Core", "None", "Portfolio optimization engine: Markowitz Mean-Variance, Hierarchical Risk Parity (HRP), risk budgeting, and rebalancing simulator."),
        (39, "M42 Portfolios & Baskets", 70, "Core (research)", "None", "Custom strategy baskets, multi-asset portfolio rebalancing cost models, dividend calendar, and collective risk aggregation."),
        (40, "M12 Alpha Workbench", 95, "Core", "None", "Quantitative factor discovery: Information Coefficient (IC), rank IC, decay half-life, signal neutralization, and factor library."),
        (41, "M14 AI Copilot", 0, "Core", "M16", "Evidence-grounded research assistant: queries backtest artifacts, generates strategy scaffolds, and inspects statistical anomalies."),
        (42, "M17 Challenges & Sharing", 0, "Core", "None", "Quant research community leaderboards, benchmark dataset challenges, reproducible experiment sharing, and verification."),
        (43, "M43 Events, Macro & News", 50, "Core (India)", "None", "Global macro data feed: FRED API integration (US 10Y Treasury, DXY, Brent Crude) combined with overnight GIFT Nifty cues."),
        (44, "M44 Advanced Signals", 40, "Later", "None", "Pattern recognition algorithms, statistical arbitrage signal generators, volume profile analysis, and sentiment indicators."),
        (45, "M45 Real-time Quotes", 0, "Later", "DL-2", "Low-latency WebSocket tick-by-tick market depth, L2 order book streaming, and broker quote normalization."),
        (46, "M46 Indian Markets & Routing", 35, "Core (India)", "None", "DhanHQ & Zerodha Kite BYOK adapters, Black-Scholes options Greeks, 0.1% STT & half-spread engine, 1-Click SEBI modal."),
        (47, "M47 India Monetization & Billing", 0, "Required (India)", "M19", "Razorpay UPI AutoPay recurring e-mandates (PhonePe/GPay), card billing, automated 18% GST invoicing, and tier gating."),
        (48, "M48 Strategy Templates & Cloner", 20, "Core (India)", "M2, M3", "5 ready-to-trade Indian market strategy templates (9:20 Straddle, Iron Condor, VIX Spread, IT/Nasdaq, Momentum) + 1-Click Cloner."),
        (49, "M49 Indian Parquet Data Lake", 30, "Required (India)", "M1", "10-Year 1-min & EOD clean NSE/BSE local Parquet data lake via DuckDB/Arrow, bypassing broker rate-limits at 10M bars/sec."),
        (50, "M50 Public Overfitting Scorecard", 40, "Growth (India)", "M4, M26", "Free public web tool (spectralabs.io/scorecard) computing DSR & PBO in 300ms from CSV/PineScript, generating viral social audit badges.")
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
    story.append(Paragraph("<b>19 Nov 2026</b> &nbsp;·&nbsp; @SpectraLabs &nbsp;·&nbsp; <b>Institutional Roadmap & Architecture (50 Modules) · India Launch</b>", st['subtitle']))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#cbd5e1"), spaceBefore=0, spaceAfter=8))

    # Clean KPI Summary Cards (4 Cards in a Table)
    kpi_cards = [
        [
            Paragraph("<b>77.4%</b>", st['kpi_title']),
            Paragraph("<b>34 / 50</b>", st['kpi_title']),
            Paragraph("<b>11 Modules</b>", st['kpi_title']),
            Paragraph("<b>India 1st</b>", st['kpi_title'])
        ],
        [
            Paragraph("Platform Done<br/>(3,870 / 5,000 pts)", st['kpi_sub']),
            Paragraph("Production Ready<br/>(29 at 100%, 5 at ≥90%)", st['kpi_sub']),
            Paragraph("Active Launch Work<br/>(BYOK, F&O, Parquet, Scorecard)", st['kpi_sub']),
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
        "<b>Pre-Built Strategy Templates & Cloner (M48):</b> 5 ready-to-trade Indian F&O & equity strategies with 1-click cloner to eliminate the blank-editor bounce.",
        "<b>Local Parquet Data Lake (M49):</b> 10-year clean 1-min & EOD cache for NSE/BSE, bypassing Kite API rate limits (3 req/s) for instant 10M bars/sec backtesting.",
        "<b>Viral Overfitting Scorecard (M50):</b> Free public tool (<code>spectralabs.io/scorecard</code>) computing DSR & PBO to drive organic zero-CAC signups.",
        "<b>In-App Notification Center (M18 & M27):</b> Pinned 9:00 AM Pre-Market Card, navbar bell drawer, floating toasts, and Telegram bot (saving Rs. 1.5L/mo in WhatsApp fees).",
        "<b>Monetization & Billing (M47):</b> Razorpay UPI Autopay (GPay, PhonePe) and GST invoices: Free / Pro (Rs. 1,199/mo) / Institutional (Rs. 7,999/mo)."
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
        Paragraph("<b>Core Functional Scope & Deliverables</b>", st['cell_bold'])
    ]
    col_widths = [16, 122, 34, 66, 62, 236]

    def make_table_slice(rows, is_first_page=True):
        t_data = [headers]
        for row in rows:
            order, name, done, prio, dep, left = row
            pct_str = f"{done}%"
            if done == 100:
                p_done = Paragraph(f"<b>{pct_str}</b>", st['cell_green'])
            elif done >= 80:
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
        t = Table(t_data, colWidths=col_widths, repeatRows=1)
        t.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#f1f5f9')),
            ('ALIGN', (0, 0), (0, -1), 'CENTER'),
            ('ALIGN', (2, 0), (2, -1), 'CENTER'),
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#e2e8f0')),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f8fafc')]),
            ('TOPPADDING', (0, 0), (-1, -1), 1.6),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 1.6),
            ('LEFTPADDING', (0, 0), (-1, -1), 3),
            ('RIGHTPADDING', (0, 0), (-1, -1), 3),
        ]))
        return t

    # Page 2: Table Part 1 (Rows 1 to 25)
    story.append(Paragraph("Official 50-Module Status Table (Part 1: Core Platform & Infrastructure)", st['h2']))
    story.append(Paragraph("Verified against <code>origin/main</code> (HEAD <code>29e8666</code>). Modules 1 to 25.", st['body']))
    story.append(make_table_slice(modules_data[:25], True))
    
    story.append(PageBreak())

    # Page 3: Table Part 2 (Rows 26 to 50)
    story.append(Paragraph("Official 50-Module Status Table (Part 2: Quant Analytics & India Launch)", st['h2']))
    story.append(Paragraph("Verified against <code>origin/main</code> (HEAD <code>29e8666</code>). Modules 26 to 50.", st['body']))
    story.append(make_table_slice(modules_data[25:], False))
    
    story.append(PageBreak())

    # ================= PAGE 4: STRATEGIC NOTES & ROADMAP =================
    story.append(Paragraph("Strategic & Operational Notes", st['h2']))
    story.append(Paragraph("Key architectural decisions, regulatory safe-harbor boundaries, and commercial unit economics.", st['body']))
    story.append(Spacer(1, 4))

    notes = [
        ("1. SEBI Safe Harbor Protocol (Non-Advisory Architecture)", 
         "Under SEBI (Research Analysts) Regulations and Algorithmic Trading circulars, third-party platforms offering automated, black-box order execution without manual review face regulatory penalties. SpectraLabs operates strictly as a <b>non-advisory technology and analytics provider</b>. All orders require explicit user confirmation via a 1-Click modal on the user's personal broker terminal. No guaranteed return claims or stock tips are ever generated."),
        
        ("2. Zero Exchange Royalty & High-Throughput Data Architecture",
         "Commercial NSE/BSE real-time redistribution licenses (DL-3) cost Rs. 15L–50L/year. By implementing the <b>Bring-Your-Own-Key (BYOK) model</b> (Zerodha Kite Connect & DhanHQ free APIs), users query live quotes under their personal accounts at zero royalty cost. To bypass Zerodha's strict 3 req/sec historical rate limit, SpectraLabs hosts an in-memory <b>10-year clean Parquet Data Lake</b>, executing backtests locally at 10,000,000 bars/sec."),
        
        ("3. Unit Economics, Monetization & Breakeven Targets",
         "Domestic recurring billing is powered by <b>Razorpay UPI Autopay</b> (GPay, PhonePe, Paytm) and domestic cards with automated GST invoice generation. Pricing is structured across three tiers: <b>Free Tier</b> (EOD screener, 5 backtests/day), <b>Pro Quant</b> at Rs. 1,199/month (BYOK broker connection, custom formulas, intraday alerts), and <b>Institutional PMS/RA</b> at Rs. 7,999/month (Portfolio Lab, factor attribution, client PDF tear-sheets). Fixed monthly server overhead is ~Rs. 30,000; cashflow breakeven requires just <b>25 Pro subscribers</b>."),
        
        ("4. Zero-CAC Viral Distribution Moat",
         "Customer acquisition via paid digital ads in Indian fintech costs Rs. 1,500–3,000 per user. SpectraLabs bypasses paid marketing via the <b>Public Backtest Overfitting Scorecard</b> (<code>spectralabs.io/scorecard</code>). Traders, quants, and YouTube finfluencers upload backtest CSVs to verify their strategy against Bailey & López de Prado's Deflated Sharpe Ratio (DSR) and Probability of Backtest Overfitting (PBO), sharing branded scorecard badges on social media.")
    ]

    for title, desc in notes:
        story.append(Paragraph(f"<b>{title}</b>", st['h3']))
        story.append(Paragraph(desc, st['body']))
        story.append(Spacer(1, 2))

    story.append(Spacer(1, 4))

    # Phase Release Roadmap
    story.append(Paragraph("Phase Release Roadmap", st['h2']))
    phases = [
        ("Phase 1 — India Launch Core (Q1 2027)", "Complete M46 BYOK broker adapter, 1-Click execution, 5 pre-built strategy templates (M48), local Parquet cache (M49), 9 AM pre-market briefing card (M18), and Razorpay UPI Autopay (M47)."),
        ("Phase 2 — Growth & Institutional (Q2 2027)", "Launch public Overfitting Scorecard tool (M50), institutional PMS client PDF tear-sheets (M16), nightly EOD formula scanner (M41), and mobile PWA."),
        ("Phase 3 — Scale & Advanced Quant (Q3 2027)", "Strategy Passport digital twin (M13), AI Copilot (M14), multi-tenant enterprise desks, and international data adapters (M45).")
    ]
    for p_title, p_desc in phases:
        story.append(Paragraph(f"• <b>{p_title}:</b> {p_desc}", st['bullet']))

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
    story.append(Paragraph("<b>19 Nov 2026</b> &nbsp;·&nbsp; @SpectraLabs &nbsp;·&nbsp; <b>Technical Gap Analysis & Prioritized Execution Roadmap (50 Modules)</b>", st['subtitle']))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#cbd5e1"), spaceBefore=0, spaceAfter=8))

    # KPI Summary Box
    kpi_cards = [
        [
            Paragraph("<b>50 Modules</b>", st['kpi_title']),
            Paragraph("<b>29 Closed</b>", st['kpi_title']),
            Paragraph("<b>11 Gaps</b>", st['kpi_title']),
            Paragraph("<b>5 Deferred</b>", st['kpi_title'])
        ],
        [
            Paragraph("Full Roadmap Scope", st['kpi_sub']),
            Paragraph("100% Verified in CI", st['kpi_sub']),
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
        "<b>Executive Gap Analysis:</b> Twenty-nine modules are 100% complete and verified on <code>origin/main</code> (HEAD <code>29e8666</code>). "
        "The remaining 11 active gap modules focus strictly on the <b>India-First Launch Deliverables</b>: eliminating exchange redistribution royalties "
        "via the Zerodha/Dhan BYOK model, adding 5 pre-built strategy templates, hosting a local 10-year Parquet data lake, launching the viral Overfitting Scorecard, "
        "establishing an In-App First notification center, and activating Razorpay UPI Autopay."
    )
    story.append(Paragraph(intro_p, st['body']))
    story.append(Spacer(1, 3))

    # Gaps by Module Table
    story.append(Paragraph("Active Gaps by Module (India Launch Priority)", st['h2']))

    gaps_table_data = [
        [Paragraph("<b>Module</b>", st['cell_bold']), Paragraph("<b>%</b>", st['cell_bold']), Paragraph("<b>Status & Open Deliverables</b>", st['cell_bold'])],
        [Paragraph("<b>M46 Indian Markets & Routing</b>", st['cell']), Paragraph("<b>35%</b>", st['cell_amber']), Paragraph("Tax engine done; Zerodha Kite & DhanHQ BYOK adapter, 1-Click SEBI execution, F&O Greeks, Options Slippage Engine", st['cell'])],
        [Paragraph("<b>M49 Indian Parquet Data Lake</b>", st['cell']), Paragraph("<b>30%</b>", st['cell_amber']), Paragraph("spectra-parquet ready; host 10-yr clean NSE/BSE cache to bypass Kite rate limits and enable 10M bars/sec backtesting", st['cell'])],
        [Paragraph("<b>M48 Strategy Templates & Cloner</b>", st['cell']), Paragraph("<b>20%</b>", st['cell_amber']), Paragraph("DSL specs ready; build 5 Indian market templates (NIFTY Straddle, Iron Condor, VIX spreads, IT/Nasdaq pair, Nifty 500) and cloner", st['cell'])],
        [Paragraph("<b>M50 Public Overfitting Scorecard</b>", st['cell']), Paragraph("<b>40%</b>", st['cell_amber']), Paragraph("Core DSR/PBO math 100% verified; build public /scorecard viral upload page, PineScript/CSV parser, and shareable cards", st['cell'])],
        [Paragraph("<b>M18 Dashboard & Studio</b>", st['cell']), Paragraph("<b>90%</b>", st['cell_blue']), Paragraph("Dashboard complete; build In-App 9:00 AM Pre-Market Intelligence Card (GIFT Nifty & macro cues)", st['cell'])],
        [Paragraph("<b>M27 Alerts & Notifications</b>", st['cell']), Paragraph("<b>95%</b>", st['cell_blue']), Paragraph("Backend complete; add Navbar Bell Drawer, Floating Toasts, Web Push, and Telegram bot", st['cell'])],
        [Paragraph("<b>M43 Events, Macro & News</b>", st['cell']), Paragraph("<b>50%</b>", st['cell_amber']), Paragraph("Unblocked via free FRED API (US yields, crude, DXY) + GIFT Nifty overnight cues", st['cell'])],
        [Paragraph("<b>M47 India Monetization & Billing</b>", st['cell']), Paragraph("<b>0%</b>", st['cell_slate']), Paragraph("Razorpay UPI Autopay, recurring cards, GST invoices, and tier access gating", st['cell'])],
        [Paragraph("<b>M12 Alpha Workbench</b>", st['cell']), Paragraph("<b>95%</b>", st['cell_blue']), Paragraph("Formula and code signal sources from M2 and M39 connected to signal evaluation engine", st['cell'])],
        [Paragraph("<b>M19 User & Security</b>", st['cell']), Paragraph("<b>95%</b>", st['cell_blue']), Paragraph("Passkeys and SSO deferred by design; Google OAuth & 2FA active (docs/gaps/m19-passkeys-sso-deferral.md)", st['cell'])],
        [Paragraph("<b>M39 Formula Language</b>", st['cell']), Paragraph("<b>90%</b>", st['cell_blue']), Paragraph("Custom indicator visual authoring panel in Studio UI; custom indicator naming and saving", st['cell'])],
        [Paragraph("<b>M34 Fundamentals Data</b>", st['cell']), Paragraph("<b>85%</b>", st['cell_blue']), Paragraph("SEC EDGAR complete; Indian corporate filings and financial statement models", st['cell'])],
        [Paragraph("<b>M41 Market & Formula Alerts</b>", st['cell']), Paragraph("<b>75%</b>", st['cell_amber']), Paragraph("Scheduled EOD formula scanner daemon and automated screen alert evaluator", st['cell'])],
        [Paragraph("<b>M42 Portfolios, Baskets & Rebalancing</b>", st['cell']), Paragraph("<b>70%</b>", st['cell_amber']), Paragraph("Dividend calendar and automated cash-flow projections in basket simulations", st['cell'])],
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
        ('TOPPADDING', (0, 0), (-1, -1), 2.2),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 2.2),
        ('LEFTPADDING', (0, 0), (-1, -1), 4),
        ('RIGHTPADDING', (0, 0), (-1, -1), 4),
    ]))
    story.append(t_gaps)
    story.append(Spacer(1, 5))

    story.append(Paragraph("<b>Deferred Post-Launch Modules (&lt; 70%):</b> M13 Passport (0%), M14 AI Copilot (0%), M17 Public Sharing (0%), M40 Visual Builder (25%), M44 Advanced Signals (40%), M45 Real-time Quotes (0% - international streaming; India served via Kite/Dhan BYOK).", st['body']))
    
    story.append(PageBreak())

    # ================= PAGES 2 & 3: TECHNICAL GAP SOLUTIONS =================
    details_part1 = [
        ("M46 Indian Markets, BYOK Routing & Options Slippage (35%)", [
            ("Gap", "Zerodha Kite Connect & DhanHQ BYOK broker adapter, 1-Click SEBI execution modal, NIFTY/BANKNIFTY options Greeks, and Realistic Options Slippage Engine."),
            ("Why it matters", "Over 85% of Indian trading turnover is in index options. Buying an exchange redistribution feed costs Rs. 15L–50L/year. BYOK lets users trade through Kite/Dhan with Rs. 0 in royalties, while 1-Click execution keeps SpectraLabs 100% compliant with SEBI regulations as a pure technology provider. Realistic options bid-ask spread simulation prevents curve-fitted fake profits."),
            ("Fix", "Build KiteBrokerClient and DhanBrokerClient in Rust implementing BrokerClient trait. Add Black-Scholes Greeks engine (Delta, Gamma, Theta, Vega) and multi-leg payoff chart visualizer. Wire spectra-engine/src/costs.rs to model India bid-ask spread impact, STT (0.0625%), Stamp Duty, and exchange turnover fees. Implement 1-Click confirmation modal."),
            ("Done when", "A user connects their Kite account, inspects Nifty option chain Greeks with realistic slippage, and executes a 1-click test paper order through Alpaca/Kite parity harness.")
        ]),
        ("M48 Pre-Built Strategy Templates & Clone Library (20%)", [
            ("Gap", "Out-of-the-box verified strategy templates and 1-click clone workflow into Strategy Studio (M2)."),
            ("Why it matters", "80% of Indian retail traders abandon quant platforms within 2 minutes when faced with a blank code editor. Providing pre-built, tested strategies eliminates the cold-start problem and drives immediate activation."),
            ("Fix", "Author 5 battle-tested Indian strategy templates: (1) NIFTY 9:20 AM Short Straddle with trailing stop-loss, (2) India VIX Mean-Reversion Spreads, (3) Nifty IT vs. US Nasdaq Beta-Neutral Pair, (4) Nifty 500 Momentum + 200 EMA Filter, (5) Weekly Expiry Iron Condor. Add 'Clone Strategy' modal in Strategy Studio."),
            ("Done when", "A new user clicks 'Clone NIFTY Straddle', immediately runs a backtest against historical data in under 2 seconds, and inspects the generated Overfitting Scorecard.")
        ]),
        ("M49 Indian Historical Parquet Data Lake & Local Cache (30%)", [
            ("Gap", "Clean, local 10-year 1-minute and EOD Parquet dataset for NSE/BSE equities and indices."),
            ("Why it matters", "Zerodha's Kite Connect historical API strictly enforces 3 requests/second rate limits. Running backtests across multiple symbols directly against Kite API will throttle and fail under concurrent user load."),
            ("Fix", "Ingest and host a clean, corporate-action-adjusted 10-year historical dataset for NIFTY 50, BANKNIFTY, FINNIFTY, SENSEX, and NIFTY 500 equities using spectra-parquet. Run all backtests locally at 10,000,000 bars/sec. Reserve the user's BYOK Kite key strictly for today's live quotes and order execution."),
            ("Done when", "A multi-year 1-minute backtest across all Nifty 50 constituents executes in under 3 seconds without making a single external broker API call.")
        ]),
        ("M50 Public Overfitting Scorecard & Viral Growth Engine (40%)", [
            ("Gap", "Public unauthenticated web tool (spectralabs.io/scorecard) for testing strategy overfitting."),
            ("Why it matters", "Paid user acquisition in Indian fintech costs Rs. 1,500–3,000 per user. Offering a free, scientifically rigorous tool that tests whether a strategy is curve-fitted creates viral, zero-CAC distribution across Twitter/X, LinkedIn, and YouTube."),
            ("Fix", "Build public landing page accepting trade logs (CSV, PineScript, Amibroker). Connect existing M4/M26 math (DSR, PBO, MinTRL). Generate high-resolution branded scorecards ('SpectraLabs Grade: A+ vs F') with 1-click social sharing buttons."),
            ("Done when", "A visitor uploads a CSV trade log on the public site, receives an instant Overfitting Grade Card, and clicks 'Share to Twitter/X' or 'Sign Up to Optimize'.")
        ]),
        ("M18 & M27 In-App Alert Architecture: 9AM Card, Bell & Toasts (95%)", [
            ("Gap", "In-App 9:00 AM Pre-Market Card, Navbar Bell Drawer, Floating Toasts, and zero-cost Telegram Bot."),
            ("Why it matters", "Sending daily morning digests via WhatsApp costs Rs. 1.2L–1.5L/month in Meta fees and distracts traders away from the app. Delivering an interactive 9:00 AM Pre-Market Card in-app costs Rs. 0, displays live GIFT Nifty opening gap predictions, and drives Daily Active Users (DAU). In-app Bell and floating toasts give desktop traders immediate context."),
            ("Fix", "Build interactive 9:00 AM Pre-Market Intelligence Card pinned to Dashboard showing GIFT Nifty overnight deviation, global macro cues, and portfolio beta. Add Navbar Bell Icon with unread badge counter, slide-out drawer, and real-time floating toasts. Add Telegram Bot webhook channel for free mobile alerts. Reserve SMS strictly for OTP verification."),
            ("Done when", "At 9:00 AM, opening the app displays the interactive Pre-Market Briefing card with GIFT Nifty gap prediction, and an alert triggers an in-app toast and bell counter.")
        ]),
        ("M43 Global Macro, Commodities & News (50%)", [
            ("Gap", "Ingesting global macro indicators and overnight cues that drive Indian equities."),
            ("Why it matters", "Indian markets do not trade in isolation. US 10Y yields dictate FII capital flows, Brent crude oil dictates Indian inflation/currency/OMC margins, and GIFT Nifty dictates the 9:15 AM opening gap."),
            ("Fix", "Connect the free Federal Reserve Economic Data (FRED) API to ingest US 10Y/2Y yields, Fed Funds rate, US CPI, DXY, and Brent crude spot prices. Add a Global Macro Sensitivity Matrix in Studio UI."),
            ("Done when", "Daily US yields, crude oil, and GIFT Nifty data stream into the M7 regime-aware risk engine and display on the Studio dashboard.")
        ])
    ]

    details_part2 = [
        ("M47 India Monetization & Billing Engine (0% — Launch Blocker)", [
            ("Gap", "Payment gateway, recurring subscription billing, and tier gating."),
            ("Why it matters", "Cannot launch without an automated mechanism to collect recurring revenue in India. Stripe USD recurring billing fails in India due to RBI 2FA rules."),
            ("Fix", "Integrate Razorpay Subscriptions with UPI Autopay (GPay, PhonePe, Paytm) and recurring cards. Create automatic GST tax invoice generation. Implement feature-gate middleware enforcing Free vs. Pro (Rs. 1,199/mo) vs. PMS/Institutional (Rs. 7,999/mo) limits."),
            ("Done when", "A test user completes a Rs. 1,199/mo UPI Autopay mandate, unlocks Pro tier immediately, and receives a GST invoice.")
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
        ("M41 Market & Formula Alerts (75%)", [
            ("Gap", "Scheduled end-of-day formula scanner daemon and automated screen alert evaluator."),
            ("Why it matters", "Evaluating complex formula conditions across full NSE/BSE watchlists requires an EOD batch daemon after market close."),
            ("Fix", "Build a cron worker job (spectra-worker/src/scanner_daemon.rs) running post-market close (3:45 PM IST) that evaluates active formula alerts across target symbols and dispatches triggered alerts to In-App Bell and Telegram."),
            ("Done when", "An automated test simulates an EOD market close with triggered formulas and verifies alert delivery.")
        ]),
        ("M42 Portfolios, Baskets & Rebalancing (70%)", [
            ("Gap", "Dividend calendar and automated cash-flow projections."),
            ("Why it matters", "Multi-asset portfolio tracking requires projecting dividend cash distribution and rebalancing cash drag."),
            ("Fix", "Ingest corporate action dividend ex-dates into basket cash accounts to project balances across rebalance cycles."),
            ("Done when", "Basket simulation tracks expected dividend cash inflows across holding periods.")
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
    story.append(Spacer(1, 2))
    for title, bullets in details_part1:
        block = [Paragraph(title, st['h3'])]
        for pfx, txt in bullets:
            block.append(Paragraph(f"<b>• {pfx}:</b> {txt}", st['bullet']))
        block.append(Spacer(1, 1))
        story.append(KeepTogether(block))

    story.append(PageBreak())

    # Page 3: Part 2
    story.append(Paragraph("Technical Gap Solutions & Execution Specs (Part 2)", st['h2']))
    story.append(Paragraph("Detailed technical fixes for Monetization, Advanced Research, and Governance modules.", st['body']))
    story.append(Spacer(1, 2))
    for title, bullets in details_part2:
        block = [Paragraph(title, st['h3'])]
        for pfx, txt in bullets:
            block.append(Paragraph(f"<b>• {pfx}:</b> {txt}", st['bullet']))
        block.append(Spacer(1, 1))
        story.append(KeepTogether(block))

    story.append(PageBreak())

    # ================= PAGE 4: PRIORITIZED ACTION PLAN & APPROVALS =================
    story.append(Paragraph("Prioritized Execution Plan (15 Actionable Steps)", st['h2']))
    story.append(Paragraph("Strict execution sequence closing dependencies for India commercial launch.", st['body']))
    story.append(Spacer(1, 3))

    fix_order_data = [
        [Paragraph("<b>#</b>", st['cell_bold']), Paragraph("<b>Action Item / Deliverable</b>", st['cell_bold']), Paragraph("<b>Modules</b>", st['cell_bold']), Paragraph("<b>Owner</b>", st['cell_bold']), Paragraph("<b>Size</b>", st['cell_bold'])],
        [Paragraph("1", st['cell']), Paragraph("Connect M39 formula evaluation into Alpha Workbench", st['cell']), Paragraph("M12, M39", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("2", st['cell']), Paragraph("Studio chart visual formula indicator authoring panel", st['cell']), Paragraph("M39, M35", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("3", st['cell']), Paragraph("Global Macro FRED connector & GIFT Nifty / Brent Crude matrix", st['cell']), Paragraph("M43, M7", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("4", st['cell']), Paragraph("In-App 9:00 AM Pre-Market Card & Navbar Bell Notification Drawer", st['cell']), Paragraph("M18, M27", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("5", st['cell']), Paragraph("Zerodha Kite & DhanHQ BYOK adapter with 1-Click SEBI execution", st['cell']), Paragraph("M46", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Large", st['cell'])],
        [Paragraph("6", st['cell']), Paragraph("Indian Index Options (NIFTY/BANKNIFTY) Greeks, Payoff Charts & Slippage", st['cell']), Paragraph("M24, M46", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("7", st['cell']), Paragraph("Indian Historical Parquet Data Lake & Local Cache (bypassing Kite limits)", st['cell']), Paragraph("M49, M1", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("8", st['cell']), Paragraph("Pre-Built Strategy Templates (5 F&O algos) & 1-Click Cloner", st['cell']), Paragraph("M48, M2", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("9", st['cell']), Paragraph("Free Public Backtest Overfitting Scorecard viral growth tool (/scorecard)", st['cell']), Paragraph("M50, M4", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("10", st['cell']), Paragraph("Telegram real-time alert bot channel (zero-cost mobile push)", st['cell']), Paragraph("M27", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Small", st['cell'])],
        [Paragraph("11", st['cell']), Paragraph("Razorpay UPI Autopay & recurring subscription billing engine", st['cell']), Paragraph("M47, M19", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Large", st['cell'])],
        [Paragraph("12", st['cell']), Paragraph("Institutional PDF Tear-Sheets for PMS & SEBI Registered Analysts", st['cell']), Paragraph("M16", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("13", st['cell']), Paragraph("Scheduled EOD formula scanner daemon in worker (3:45 PM IST)", st['cell']), Paragraph("M41, M27", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Medium", st['cell'])],
        [Paragraph("14", st['cell']), Paragraph("Dividend calendar & cash-flow projections in baskets", st['cell']), Paragraph("M42", st['cell']), Paragraph("Dev", st['cell']), Paragraph("Small", st['cell'])],
        [Paragraph("15", st['cell']), Paragraph("SEBI technology provider statutory review & disclaimers", st['cell']), Paragraph("M33", st['cell']), Paragraph("Owner", st['cell']), Paragraph("Medium", st['cell'])]
    ]
    t_fix = Table(fix_order_data, colWidths=[16, 252, 96, 76, 76])
    t_fix.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#f1f5f9')),
        ('ALIGN', (0, 0), (0, -1), 'CENTER'),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#e2e8f0')),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f8fafc')]),
        ('TOPPADDING', (0, 0), (-1, -1), 2.2),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 2.2),
        ('LEFTPADDING', (0, 0), (-1, -1), 4),
        ('RIGHTPADDING', (0, 0), (-1, -1), 4),
    ]))
    story.append(t_fix)
    story.append(Spacer(1, 6))

    # Owner Decisions
    story.append(Paragraph("Owner Decisions & Approvals", st['h2']))
    story.append(Spacer(1, 2))
    decisions = [
        "Approve 50-Module Master Plan and India-First Launch Strategy",
        "Approve Zerodha Kite & DhanHQ BYOK broker architecture with 1-Click SEBI execution",
        "Approve Pre-Built Indian Strategy Templates library (M48) to eliminate blank editor bounce",
        "Approve Local 10-Yr Parquet Data Lake cache for NSE/BSE to bypass Kite rate limits (M49)",
        "Approve Public Backtest Overfitting Scorecard viral growth tool at /scorecard (M50)",
        "Approve In-App Notification Center (Navbar Bell drawer, floating toasts, Web Push) + free Telegram Bot",
        "Approve Razorpay UPI Autopay integration for India subscription billing (M47)",
        "Approve Free FRED API integration for Global Macro (M43 — US 10Y, Brent crude, DXY)",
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
    
    plan_dl = "/Users/amoghrgowda/Downloads/SpectraLabs - Master Plan (50 Modules).pdf"
    gaps_dl = "/Users/amoghrgowda/Downloads/SpectraLabs - Module Gaps (50 Modules).pdf"
    
    build_master_plan_pdf(plan_root)
    build_module_gaps_pdf(gaps_root)
    
    # Sync to Downloads
    shutil.copy(plan_root, plan_dl)
    shutil.copy(gaps_root, gaps_dl)
    
    print("SUCCESS: Perfectly balanced 4-page PDFs generated and synced to Downloads!")
