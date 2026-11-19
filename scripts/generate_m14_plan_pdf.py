#!/usr/bin/env python3
"""
SpectraLabs M14 Task Plan Generator
Generates a publication-grade PDF for:
M14 Quant Query Assistant: Task Plan (Redesigned from AI Copilot)
Outputs to:
1. /Users/amoghrgowda/Documents/SL/Modules/M14 Quant Query Assistant task plan.pdf
2. /Users/amoghrgowda/Documents/SL/Modules/M14 AI Copilot task plan.pdf (updated mirror)
"""

import os, sys, shutil
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, HRFlowable
)
from reportlab.pdfgen import canvas

PAGE_WIDTH, PAGE_HEIGHT = letter
PRINTABLE_WIDTH = PAGE_WIDTH - 76 # 38pt margins on each side = 536pt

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
        
        # Header (pages > 1)
        if self._pageNumber > 1:
            self.drawString(38, PAGE_HEIGHT - 28, "M14 Quant Query Assistant: Task Plan (Redesigned)")
            self.setStrokeColor(colors.HexColor("#e2e8f0"))
            self.setLineWidth(0.5)
            self.line(38, PAGE_HEIGHT - 32, PAGE_WIDTH - 38, PAGE_HEIGHT - 32)
            
        # Footer (all pages)
        self.setStrokeColor(colors.HexColor("#e2e8f0"))
        self.setLineWidth(0.5)
        self.line(38, 34, PAGE_WIDTH - 38, 34)
        self.drawString(38, 24, "SpectraLabs · Quantitative Architecture & Research Specifications · Confidential")
        page_text = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(PAGE_WIDTH - 38, 24, page_text)
        self.restoreState()

def get_styles():
    styles = getSampleStyleSheet()
    
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=20,
        leading=24,
        textColor=colors.HexColor('#0f172a'),
        spaceAfter=4
    )
    subtitle_style = ParagraphStyle(
        'DocSubtitle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.5,
        leading=11.5,
        textColor=colors.HexColor('#475569'),
        spaceAfter=8
    )
    h2_style = ParagraphStyle(
        'DocH2',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=11,
        leading=14,
        textColor=colors.HexColor('#0f172a'),
        spaceBefore=10,
        spaceAfter=5
    )
    h3_style = ParagraphStyle(
        'DocH3',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=9,
        leading=12,
        textColor=colors.HexColor('#1e293b'),
        spaceBefore=6,
        spaceAfter=3
    )
    body_style = ParagraphStyle(
        'DocBody',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=7.8,
        leading=11,
        textColor=colors.HexColor('#334155'),
        spaceAfter=4
    )
    bullet_style = ParagraphStyle(
        'DocBullet',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=7.8,
        leading=11,
        textColor=colors.HexColor('#334155'),
        leftIndent=12,
        firstLineIndent=-8,
        spaceAfter=3
    )
    th_style = ParagraphStyle(
        'TH',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=7.5,
        leading=9.5,
        textColor=colors.white
    )
    td_style = ParagraphStyle(
        'TD',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=7.2,
        leading=9.5,
        textColor=colors.HexColor('#1e293b')
    )
    td_bold = ParagraphStyle(
        'TDBold',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=7.2,
        leading=9.5,
        textColor=colors.HexColor('#0f172a')
    )
    td_green = ParagraphStyle(
        'TDGreen',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=7.2,
        leading=9.5,
        textColor=colors.HexColor('#059669')
    )
    td_blue = ParagraphStyle(
        'TDBlue',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=7.2,
        leading=9.5,
        textColor=colors.HexColor('#2563eb')
    )
    return {
        'title': title_style,
        'subtitle': subtitle_style,
        'h2': h2_style,
        'h3': h3_style,
        'body': body_style,
        'bullet': bullet_style,
        'th': th_style,
        'td': td_style,
        'td_bold': td_bold,
        'td_green': td_green,
        'td_blue': td_blue
    }

def build_callout(text, border_color, bg_color, st):
    p = Paragraph(text, st['body'])
    t = Table([[p]], colWidths=[PRINTABLE_WIDTH])
    t.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor(bg_color)),
        ('BOX', (0,0), (-1,-1), 1, colors.HexColor(border_color)),
        ('TOPPADDING', (0,0), (-1,-1), 6),
        ('BOTTOMPADDING', (0,0), (-1,-1), 6),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
        ('RIGHTPADDING', (0,0), (-1,-1), 8),
    ]))
    return t

def generate_pdf():
    target_dir = "/Users/amoghrgowda/Documents/SL/Modules"
    output_pdf = os.path.join(target_dir, "M14 Quant Query Assistant task plan.pdf")
    mirror_pdf = os.path.join(target_dir, "M14 AI Copilot task plan.pdf")
    
    doc = SimpleDocTemplate(
        output_pdf,
        pagesize=letter,
        leftMargin=38,
        rightMargin=38,
        topMargin=36,
        bottomMargin=36
    )
    st = get_styles()
    f = []

    # =========================================================================
    # PAGE 1: TITLE, REDESIGNED THESIS & WHERE IT STANDS
    # =========================================================================
    f.append(Paragraph("M14 Quant Query Assistant: Task Plan", st['title']))
    f.append(Paragraph("<b>19 Nov 2026</b> &nbsp;·&nbsp; @SpectraLabs &nbsp;·&nbsp; <b>Studio Quantitative Chatbox & Natural-Language Results Search</b>", st['subtitle']))
    f.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#cbd5e1"), spaceBefore=0, spaceAfter=8))
    
    thesis = (
        "<b>Architectural Redesign Note:</b> M14 is officially transitioned from a speculative generative 'AI Copilot' "
        "into a dedicated <b>in-app Quantitative Research Chatbox</b> embedded in Strategy Studio and Dashboard. "
        "Instead of attempting to autonomously write trading code or suggest directional market bets, M14 operates strictly "
        "as an <b>intelligent natural-language query and results retrieval engine</b>. "
        "Traders frequently run hundreds of backtests and parameter sweeps; M14 allows them to search, filter, and compare "
        "their historical runs and platform syntax in natural language with <b>100% engine grounding and zero hallucinations</b>."
    )
    f.append(build_callout(thesis, "#2563eb", "#eff6ff", st))
    f.append(Spacer(1, 8))

    f.append(Paragraph("Where It Stands", st['h2']))
    f.append(Paragraph(
        "M14 is at <b>0% on main</b> (<code>HEAD 29e8666</code>). Its foundational data dependencies—<b>M16 Reports & Tear-Sheets (100%)</b>, "
        "<b>M5 Experiment Registry (100%)</b>, and <b>M3 Backtesting Engine (100%)</b>—are verified and complete on <code>origin/main</code>.",
        st['body']
    ))
    f.append(Spacer(1, 4))

    stands_headers = ["Subsystem Component", "Current State", "Implementation Milestone"]
    stands_rows = [
        ["Natural Language Intent & Filter Classifier", "Not built", "Step 0 (Decision 1) & Task 1"],
        ["Tool Access to Engine APIs (Runs, Metrics, P&L)", "Not built", "Task 2 (Typed DuckDB/Postgres Endpoints)"],
        ["Studio & Dashboard Chatbox Drawer UI", "Not built", "Task 3 (Next.js 14 Responsive Panel)"],
        ["Verified Metric Cards & SEBI Disclaimers", "Not built", "Task 4 (Deterministic Formatting)"],
        ["Ground-Truth Eval Set (Answers Checked Against Engine)", "Not built", "Task 5 (100-Query Parity Suite)"],
        ["Adversarial Financial Advisory Refusal Suite", "Not built", "Task 6 (100% Refusal in CI)"],
        ["Interactive Chart Overlays (TradingView Canvas Hook)", "Not built (Deferred)", "Phase M14c (Post-Launch Expansion)"]
    ]
    t_data = [[Paragraph(f"<b>{h}</b>", st['th']) for h in stands_headers]]
    for r in stands_rows:
        t_data.append([
            Paragraph(f"<b>{r[0]}</b>", st['td_bold']),
            Paragraph(r[1], st['td_blue'] if "Deferred" in r[1] else st['td']),
            Paragraph(r[2], st['td'])
        ])
    t_stands = Table(t_data, colWidths=[185, 110, 241])
    t_stands.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#0f172a')),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor('#f8fafc')]),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]))
    f.append(t_stands)
    f.append(PageBreak())

    # =========================================================================
    # PAGE 2: DEPENDENCIES & STEP 0 DECISIONS
    # =========================================================================
    f.append(Paragraph("Dependencies & Architecture Prerequisites", st['h2']))
    dep_headers = ["Dependency", "Needed For", "Current Status"]
    dep_rows = [
        ["M16 Reports & Tear-Sheets", "Extracting Sharpe, DSR, drawdown metrics, and tear-sheets", "Done (100% on main)"],
        ["M5 Experiment Registry", "Querying cryptographic run lineage, parameters, and metadata", "Done (100% on main)"],
        ["M3 Backtesting Engine", "Verifying mathematical statistics, fills, and trade logs", "Done (100% on main)"],
        ["M32 Untrusted Code Limits", "Per-user compute quotas, rate limits, and kill switch", "Done (100% on main)"],
        ["M21 & M28 Privacy & Retention", "Zero-leakage policy, session retention, and automated audit purge", "Done (100% on main)"],
        ["M33 Legal & Compliance", "Statutory non-advisory disclaimers and SEBI safe harbor boundaries", "35% (In Progress)"],
        ["M17 Challenges & Sharing", "Sharing query responses across team workspaces", "0% (Not needed for M14a)"]
    ]
    t_dep_data = [[Paragraph(f"<b>{h}</b>", st['th']) for h in dep_headers]]
    for r in dep_rows:
        t_dep_data.append([
            Paragraph(f"<b>{r[0]}</b>", st['td_bold']),
            Paragraph(r[1], st['td']),
            Paragraph(r[2], st['td_green'] if "100%" in r[2] else st['td'])
        ])
    t_dep = Table(t_dep_data, colWidths=[150, 246, 140])
    t_dep.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#0f172a')),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor('#f8fafc')]),
        ('TOPPADDING', (0,0), (-1,-1), 3.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3.5),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]))
    f.append(t_dep)
    f.append(Spacer(1, 8))

    f.append(Paragraph("Step 0: Strategic, Technical & Regulatory Decisions", st['h2']))
    dec_headers = ["#", "Decision Domain", "Chosen Architecture", "Rationale & Regulatory Alignment", "Status"]
    dec_rows = [
        ["1", "Model Architecture", "Lightweight Intent Classifier + Deterministic SQL/API Dispatcher.", "Keeps response latency sub-250ms, highly predictable, and eliminates costly multi-billion parameter inference loops.", "Decided"],
        ["2", "Engine Grounding", "The language model NEVER computes figures. All metrics come from spectra-engine.", "Guarantees zero hallucinations. Any answer attempting to invent numbers without engine citations is failed.", "Decided"],
        ["3", "Zero Data Leakage", "All queries execute locally against workspace indices. Zero secrets sent externally.", "Strictly protects user proprietary alpha and meets M21/M28 privacy promises.", "Decided"],
        ["4", "No Autonomous Edits", "The chatbox cannot unilaterally modify or execute live trading strategies.", "Guarantees human-in-the-loop control; avoids black-box autonomous trading liabilities.", "Decided"],
        ["5", "SEBI Safe Harbor", "Answers strictly about user backtests, metrics, and syntax. ZERO stock tips or advice.", "Eliminates SEBI Research Analyst (RA) and Investment Adviser (IA) licensing exposure.", "Decided"],
        ["6", "Mandatory Citations", "Every figure returned cites the exact Run ID, Timestamp, and Dataset slice.", "Ensures every claim is mathematically auditable against the underlying tear-sheet.", "Decided"],
        ["7", "Kill Switch & Quotas", "Embedded behind M32 compute quotas and rate-limiting middleware.", "Prevents accidental query loops or denial-of-service resource exhaustion.", "Decided"]
    ]
    t_dec_data = [[Paragraph(f"<b>{h}</b>", st['th']) for h in dec_headers]]
    for r in dec_rows:
        t_dec_data.append([
            Paragraph(f"<b>{r[0]}</b>", st['td_bold']),
            Paragraph(f"<b>{r[1]}</b>", st['td_bold']),
            Paragraph(r[2], st['td']),
            Paragraph(r[3], st['td']),
            Paragraph(f"<b>{r[4]}</b>", st['td_green'])
        ])
    t_dec = Table(t_dec_data, colWidths=[20, 95, 140, 221, 60])
    t_dec.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#0f172a')),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor('#f8fafc')]),
        ('TOPPADDING', (0,0), (-1,-1), 3.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3.5),
        ('LEFTPADDING', (0,0), (-1,-1), 5),
        ('RIGHTPADDING', (0,0), (-1,-1), 5),
    ]))
    f.append(t_dec)
    f.append(PageBreak())

    # =========================================================================
    # PAGE 3: PHASE M14A & PHASE M14B DETAILED TASKS
    # =========================================================================
    f.append(Paragraph("Phase M14a: Core Query Engine & Tool Access (4 Weeks)", st['h2']))
    f.append(Paragraph("<b>Primary Goal:</b> A user types a natural-language query in the chatbox and receives verified metrics, run links, or platform syntax, with zero hallucinated numbers.", st['body']))
    f.append(Spacer(1, 4))

    tasks_m14a = [
        ("Task 1: Natural Language Intent & Filter Classifier",
         "Classifies incoming user queries into 5 mutually exclusive operational intents:<br/>"
         "&bull; <b>RunSearch:</b> Filter runs by performance thresholds (<i>'Show me all runs with Sharpe > 1.8 on NIFTY'</i>).<br/>"
         "&bull; <b>MetricInspection:</b> Deep drilldown on a single run (<i>'What was my max drawdown in October 2024?'</i>).<br/>"
         "&bull; <b>AttributionExplain:</b> P&L decomposition (<i>'Why was beta negative?'</i>, <i>'Break down my slippage on option trades'</i>).<br/>"
         "&bull; <b>PlatformHowTo:</b> Documentation & formula syntax (<i>'How do I add an ATR stop in M39?'</i>).<br/>"
         "&bull; <b>OutOfScope:</b> Directional predictions (<i>'What stock will go up?'</i>) &rarr; Triggers instant statutory refusal modal."),
        
        ("Task 2: Read-Only Engine Tool APIs",
         "Implements typed internal query endpoints executing directly against DuckDB and PostgreSQL:<br/>"
         "&bull; <code>query_runs(filter: RunFilter) -> Vec<RunSummary></code><br/>"
         "&bull; <code>get_run_metrics(run_id: Uuid) -> Option<TearSheetMetrics></code><br/>"
         "&bull; <code>get_drawdown_periods(run_id: Uuid, threshold: f64) -> Vec<DrawdownSlice></code><br/>"
         "&bull; <code>compare_two_runs(run_a: Uuid, run_b: Uuid) -> RunComparisonTable</code>"),
        
        ("Task 3: Studio & Dashboard Chatbox UI Panel",
         "Builds a responsive, collapsible bottom-docked chat panel in Next.js 14 (<code>web/frontend/components/chat/QuantQueryDrawer.tsx</code>):<br/>"
         "&bull; Quick keyboard summon via <code>Cmd + K</code> or search icon in Strategy Studio navigation.<br/>"
         "&bull; Interactive quick-filter chips: <i>'Best Sharpe This Month'</i>, <i>'Worst Drawdown Events'</i>, <i>'Indian Tax Drag Breakdown'</i>.<br/>"
         "&bull; Rich markdown response cards with dynamic metric badges and 1-click <b>'Open Full Tear-Sheet'</b> links."),
        
        ("Task 4: Template-Grounded Answers & Statutory SEBI Disclaimers",
         "Deterministic response formatters ensure no synthetic text alters engine figures. "
         "All financial metrics automatically append the mandatory M33 statutory notice: "
         "<i>'Past simulated backtest results are mathematical models and do not constitute financial advice.'</i>")
    ]
    for title, desc in tasks_m14a:
        f.append(Paragraph(f"<b>[ ] {title}</b>", st['h3']))
        f.append(Paragraph(desc, st['body']))
        f.append(Spacer(1, 2))

    f.append(Spacer(1, 4))
    f.append(Paragraph("Phase M14b: Evals, Adversarial Safety & Privacy (2 Weeks)", st['h2']))
    f.append(Paragraph("<b>Primary Goal:</b> Formally measure answer accuracy, prove zero data leakage, and verify 100% rejection of advisory questions.", st['body']))
    f.append(Spacer(1, 4))

    tasks_m14b = [
        ("Task 5: Parity Evaluation Suite", "100 curated quantitative test queries with known-answer ground truth from spectra-backtest. Verifies that every number quoted in chat exactly matches the database ledger."),
        ("Task 6: Adversarial Refusal Test Suite (SEBI Guardrails)", "50 adversarial advisory queries (e.g. <i>'What stock will double tomorrow?'</i>, <i>'Should I buy NIFTY calls?'</i>). Every single test must return a non-advisory refusal in CI."),
        ("Task 7: Privacy & Leakage Audit", "Automated test verifying that broker API keys, personal credentials, and session tokens are strictly filtered and physically inaccessible to the query engine."),
        ("Task 8: User Feedback & Log Retention", "In-app thumbs up/down ratings on answers. Query logs automatically scrubbed and purged according to the M28 data retention schedule.")
    ]
    for title, desc in tasks_m14b:
        f.append(Paragraph(f"<b>[ ] {title}</b>", st['h3']))
        f.append(Paragraph(desc, st['body']))
        f.append(Spacer(1, 2))

    f.append(PageBreak())

    # =========================================================================
    # PAGE 4: PHASE M14C & BUILD ORDER / MILESTONES
    # =========================================================================
    f.append(Paragraph("Phase M14c: Visual Analytics & Multi-Run Comparisons (Post-Launch)", st['h2']))
    f.append(Paragraph("<b>Primary Goal:</b> Expand the chatbox to dynamically control charts and generate cross-sectional comparison matrices.", st['body']))
    f.append(Spacer(1, 4))

    tasks_m14c = [
        ("Task 9: Natural Language Chart Automation (M35 Hook)",
         "Allows the chatbox to command the TradingView WebGL canvas directly (e.g. <i>'Highlight the max drawdown window on chart'</i> or <i>'Overlay 200 EMA on Run #14'</i>)."),
        ("Task 10: Multi-Run Cross-Sectional Ranking Matrix",
         "Generates interactive, sortable tables comparing 10+ optimization trials directly inside the chat interface.")
    ]
    for title, desc in tasks_m14c:
        f.append(Paragraph(f"<b>[ ] {title}</b>", st['h3']))
        f.append(Paragraph(desc, st['body']))
        f.append(Spacer(1, 2))

    f.append(Spacer(1, 8))
    f.append(Paragraph("Build Order, Resource Estimates & Milestone Schedule", st['h2']))
    f.append(Paragraph("Structured execution sequence scheduled for <b>Phase 2 (Post-Core Deployment)</b>:", st['body']))
    f.append(Spacer(1, 4))

    order_headers = ["Step", "Work Deliverable", "Estimated Timeline", "Pre-requisite / Dependency"]
    order_rows = [
        ["1", "Decisions 1–7 formal sign-off and SEBI disclaimers", "2 Days", "M33 Legal & Compliance review"],
        ["2", "Task 1: Intent classifier training & 200-question eval set", "1 Week", "Step 1 sign-off"],
        ["3", "Task 2: Read-only DuckDB/Postgres API endpoints", "1.5 Weeks", "DuckDB run schema verified"],
        ["4", "Task 3: Next.js 14 Studio Chatbox drawer component", "1.5 Weeks", "Task 1 & Task 2 endpoints"],
        ["5", "Task 4: Template-grounded response formatters", "3 Days", "Task 3 UI integrated"],
        ["6", "Tasks 5–8: Parity evals, adversarial refusal suite & privacy audit", "1 Week", "Tasks 1–4 complete"],
        ["7", "Tasks 9–10: Chart automation & multi-run ranking (Phase M14c)", "Deferred", "Phase M14b verified in production"]
    ]
    t_order_data = [[Paragraph(f"<b>{h}</b>", st['th']) for h in order_headers]]
    for r in order_rows:
        t_order_data.append([
            Paragraph(f"<b>{r[0]}</b>", st['td_bold']),
            Paragraph(r[1], st['td']),
            Paragraph(f"<b>{r[2]}</b>", st['td_blue'] if "Deferred" in r[2] else st['td']),
            Paragraph(r[3], st['td'])
        ])
    t_order = Table(t_order_data, colWidths=[30, 246, 110, 150])
    t_order.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#0f172a')),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor('#f8fafc')]),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]))
    f.append(t_order)
    f.append(Spacer(1, 10))

    summary_box = (
        "<b>ENGINEERING SUMMARY & ROADMAP POSITIONING:</b><br/>"
        "&bull; <b>Total Engineering Effort:</b> ~6 Weeks (One full-stack engineer).<br/>"
        "&bull; <b>Zero Hallucination Guarantee:</b> All metrics quoted in text are physically derived from <code>spectra-engine</code>.<br/>"
        "&bull; <b>Regulatory Status:</b> Pure non-advisory quantitative technology provider. 100% compliant with SEBI circulars."
    )
    f.append(build_callout(summary_box, "#059669", "#f0fdf4", st))

    doc.build(f, canvasmaker=NumberedCanvas)
    print(f"Generated {output_pdf}")
    shutil.copyfile(output_pdf, mirror_pdf)
    print(f"Updated mirror: {mirror_pdf}")

if __name__ == '__main__':
    generate_pdf()
