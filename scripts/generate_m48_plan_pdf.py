#!/usr/bin/env python3
"""
SpectraLabs M48 Task Plan PDF Generator
Generates an exact publication-grade 5-page PDF matching the institutional format of M42 task plan.

Outputs to:
1. /Users/amoghrgowda/Documents/SL/Modules/M48 Strategy Templates and Cloner task plan.pdf
2. /Users/amoghrgowda/Documents/spectralabs/M48_Strategy_Templates_Task_Plan.pdf
"""

import os, sys, shutil
import fitz # PyMuPDF
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, Flowable
)
from reportlab.pdfgen import canvas

PAGE_WIDTH, PAGE_HEIGHT = letter # 612 x 792 pt
MARGIN = 48 # ~0.67 in margins
PRINTABLE_WIDTH = PAGE_WIDTH - 2 * MARGIN # 516 pt

class InstitutionalCanvas(canvas.Canvas):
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
        self.setFont("Times-Roman", 7.5)
        self.setFillColor(colors.HexColor("#64748b"))
        
        # Header (matching the reference document)
        self.drawString(MARGIN, PAGE_HEIGHT - 32, "M48 Strategy Templates and Cloner: task plan")
        
        # Footer (all pages)
        page_text = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(PAGE_WIDTH - MARGIN, 28, page_text)
        self.restoreState()


class CheckboxFlowable(Flowable):
    def __init__(self, size=8.5, radius=2.0, stroke_color="#94a3b8"):
        super().__init__()
        self.size = size
        self.radius = radius
        self.stroke_color = colors.HexColor(stroke_color)
        self.width = size + 4
        self.height = size + 2

    def draw(self):
        self.canv.saveState()
        self.canv.setStrokeColor(self.stroke_color)
        self.canv.setLineWidth(0.8)
        self.canv.setFillColor(colors.white)
        # Position slightly lowered so it aligns with the cap-height of the first line
        self.canv.roundRect(0, 0.5, self.size, self.size, self.radius, fill=1, stroke=1)
        self.canv.restoreState()


def get_styles():
    styles = getSampleStyleSheet()
    
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Normal'],
        fontName='Times-Bold',
        fontSize=21,
        leading=25,
        textColor=colors.HexColor('#0f172a'),
        spaceAfter=4
    )
    subtitle_style = ParagraphStyle(
        'DocSubtitle',
        parent=styles['Normal'],
        fontName='Times-Roman',
        fontSize=9.5,
        leading=13,
        textColor=colors.HexColor('#475569'),
        spaceAfter=11
    )
    h2_style = ParagraphStyle(
        'DocH2',
        parent=styles['Normal'],
        fontName='Times-Bold',
        fontSize=13,
        leading=16,
        textColor=colors.HexColor('#0f172a'),
        spaceBefore=10,
        spaceAfter=7
    )
    body_style = ParagraphStyle(
        'DocBody',
        parent=styles['Normal'],
        fontName='Times-Roman',
        fontSize=8.5,
        leading=12,
        textColor=colors.HexColor('#1e293b'),
        spaceAfter=8
    )
    goal_style = ParagraphStyle(
        'DocGoal',
        parent=styles['Normal'],
        fontName='Times-Roman',
        fontSize=8.5,
        leading=12,
        textColor=colors.HexColor('#1e293b'),
        spaceAfter=7
    )
    task_style = ParagraphStyle(
        'DocTask',
        parent=styles['Normal'],
        fontName='Times-Roman',
        fontSize=8.2,
        leading=11.5,
        textColor=colors.HexColor('#1e293b'),
    )
    done_when_style = ParagraphStyle(
        'DocDoneWhen',
        parent=styles['Normal'],
        fontName='Times-Roman',
        fontSize=8.5,
        leading=12,
        textColor=colors.HexColor('#0f172a'),
        spaceBefore=6,
        spaceAfter=8
    )
    th_style = ParagraphStyle(
        'TH',
        parent=styles['Normal'],
        fontName='Times-Bold',
        fontSize=8.0,
        leading=10.5,
        textColor=colors.HexColor('#0f172a')
    )
    td_style = ParagraphStyle(
        'TD',
        parent=styles['Normal'],
        fontName='Times-Roman',
        fontSize=7.8,
        leading=10.5,
        textColor=colors.HexColor('#1e293b')
    )
    td_bold = ParagraphStyle(
        'TDBold',
        parent=styles['Normal'],
        fontName='Times-Bold',
        fontSize=7.8,
        leading=10.5,
        textColor=colors.HexColor('#0f172a')
    )
    td_center = ParagraphStyle(
        'TDCenter',
        parent=styles['Normal'],
        fontName='Times-Roman',
        fontSize=7.8,
        leading=10.5,
        alignment=1,
        textColor=colors.HexColor('#1e293b')
    )
    
    return {
        'title': title_style,
        'subtitle': subtitle_style,
        'h2': h2_style,
        'body': body_style,
        'goal': goal_style,
        'task': task_style,
        'done_when': done_when_style,
        'th': th_style,
        'td': td_style,
        'td_bold': td_bold,
        'td_center': td_center
    }


def make_task_item(text, st):
    p = Paragraph(text, st['task'])
    cb = CheckboxFlowable(size=8.5, radius=2.0)
    t = Table([[cb, p]], colWidths=[16, PRINTABLE_WIDTH - 16])
    t.setStyle(TableStyle([
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('LEFTPADDING', (0,0), (-1,-1), 0),
        ('RIGHTPADDING', (0,0), (-1,-1), 0),
        ('TOPPADDING', (0,0), (-1,-1), 1.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4.5),
    ]))
    return t


def build_pdf(filename):
    st = get_styles()
    doc = SimpleDocTemplate(
        filename,
        pagesize=letter,
        leftMargin=MARGIN,
        rightMargin=MARGIN,
        topMargin=MARGIN,
        bottomMargin=MARGIN
    )
    
    story = []
    
    # -------------------------------------------------------------
    # PAGE 1: Title, Where it stands, Table part 1
    # -------------------------------------------------------------
    story.append(Spacer(1, 4))
    story.append(Paragraph("M48 Strategy Templates and Cloner:<br/>task plan", st['title']))
    story.append(Paragraph("19 Nov 2026 &middot; @SpectraLabs", st['subtitle']))
    
    intro_p = (
        "M48 builds on Strategy Studio (M2), the strategy versioning API, the quantitative DSL parser "
        "and AST evaluator, and the backtesting engine (M3). It introduces 5 production-grade, battle-tested "
        "Indian market algorithmic strategy templates, an out-of-the-box Strategy Cloner workflow, and the "
        "SEBI mandatory parameter customization gate. Templates are published as open academic and research "
        "baselines, eliminating the cold-start barrier for quantitative traders while maintaining strict "
        "non-advisory regulatory safe harbor. It sits in Phase E5 of the Indian launch roadmap, alongside M46 and M50."
    )
    story.append(Paragraph(intro_p, st['body']))
    
    story.append(Paragraph("Where it stands", st['h2']))
    
    stands_p = (
        "M48 is at 20% on main (HEAD 29e8666). The underlying strategy storage engine, versioning schema, "
        "Monaco code editor, DSL parser/evaluator, and backtest runner are 100% complete and verified on main. "
        "The template catalog data model, cloner API endpoints, template library browser UI, and the 5 specific "
        "Indian F&O strategy template implementations were not found on main."
    )
    story.append(Paragraph(stands_p, st['body']))
    
    where_data = [
        [Paragraph("Piece", st['th']), Paragraph("State", st['th']), Paragraph("Where", st['th'])],
        [Paragraph("Strategy persistence, versions & drafts", st['td']), Paragraph("Done", st['td']), Paragraph("crates/spectra-api/src/strategies_api.rs, migration 20261021000001_strategies.sql", st['td'])],
        [Paragraph("DSL lexer, parser, and AST evaluator", st['td']), Paragraph("Done", st['td']), Paragraph("crates/spectra-engine/src/dsl/", st['td'])],
        [Paragraph("Backtest execution and order queue", st['td']), Paragraph("Done", st['td']), Paragraph("crates/spectra-engine/src/backtest.rs", st['td'])],
        [Paragraph("Strategy Studio Monaco screen", st['td']), Paragraph("Exists", st['td']), Paragraph("web/frontend/components/studio/StrategyStudio.tsx", st['td'])],
        [Paragraph("Template catalog data model & migration", st['td']), Paragraph("Not built", st['td']), Paragraph("crates/spectra-db/src/strategy_templates.rs", st['td'])],
        [Paragraph("The 5 Indian F&O Strategy Templates", st['td']), Paragraph("Not built", st['td']), Paragraph("crates/spectra-engine/src/templates/", st['td'])],
        [Paragraph("Cloner API endpoints (/api/v1/strategy-templates)", st['td']), Paragraph("Not built", st['td']), Paragraph("crates/spectra-api/src/strategy_templates_api.rs", st['td'])],
        [Paragraph("Template Gallery & Clone Modal UI", st['td']), Paragraph("Not built", st['td']), Paragraph("web/frontend/components/studio/TemplateGalleryModal.tsx", st['td'])],
        [Paragraph("Parameter schema & visual slider panel", st['td']), Paragraph("Not built", st['td']), Paragraph("web/frontend/components/studio/ParameterSliderPanel.tsx", st['td'])],
    ]
    
    t_where = Table(where_data, colWidths=[140, 66, 310])
    t_where.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#f8fafc')),
        ('LINEBELOW', (0,0), (-1,0), 0.75, colors.HexColor('#cbd5e1')),
        ('LINEBELOW', (0,1), (-1,-1), 0.4, colors.HexColor('#e2e8f0')),
        ('LINEABOVE', (0,0), (-1,0), 0.75, colors.HexColor('#cbd5e1')),
        ('TOPPADDING', (0,0), (-1,-1), 4.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4.5),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
    ]))
    story.append(t_where)
    
    # Strict PageBreak to Page 2
    story.append(PageBreak())
    
    # -------------------------------------------------------------
    # PAGE 2: Where it stands remaining row + Dependencies + Decisions (1-6)
    # -------------------------------------------------------------
    where_cont = [
        [Paragraph("Piece", st['th']), Paragraph("State", st['th']), Paragraph("Where", st['th'])],
        [Paragraph("Mandatory parameter customization gate (SEBI)", st['td']), Paragraph("Not built", st['td']), Paragraph("Backend validation hook on execution arming", st['td'])],
    ]
    t_where_cont = Table(where_cont, colWidths=[140, 66, 310])
    t_where_cont.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#f8fafc')),
        ('LINEBELOW', (0,0), (-1,0), 0.75, colors.HexColor('#cbd5e1')),
        ('LINEBELOW', (0,1), (-1,-1), 0.75, colors.HexColor('#cbd5e1')),
        ('LINEABOVE', (0,0), (-1,0), 0.75, colors.HexColor('#cbd5e1')),
        ('TOPPADDING', (0,0), (-1,-1), 4.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4.5),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
    ]))
    story.append(t_where_cont)
    story.append(Spacer(1, 8))
    
    story.append(Paragraph("Dependencies and blockers", st['h2']))
    
    dep_data = [
        [Paragraph("Dependency", st['th']), Paragraph("Needed for", st['th']), Paragraph("Status", st['th'])],
        [Paragraph("M2 Strategy Studio", st['td_bold']), Paragraph("The Monaco editor, strategy creation, and versioning", st['td']), Paragraph("Done (100%)", st['td'])],
        [Paragraph("M3 Backtesting Engine", st['td_bold']), Paragraph("Multi-asset bar runner, order queue, and metrics", st['td']), Paragraph("Done (100%)", st['td'])],
        [Paragraph("M46 Indian Markets & Costs", st['td_bold']), Paragraph("NIFTY/BANKNIFTY lot sizes, weekly expiries, and 0.1% STT tax engine", st['td']), Paragraph("Check tracker (35%)", st['td'])],
        [Paragraph("M32 Untrusted Code Limits", st['td_bold']), Paragraph("WASM runtime and CPU cycle fuel limits for custom DSL", st['td']), Paragraph("Done (100%)", st['td'])],
        [Paragraph("M33 Disclaimers", st['td_bold']), Paragraph("Academic baseline wording and non-advisory disclaimers", st['td']), Paragraph("Gate under M33 (35%)", st['td'])],
        [Paragraph("M50 Strategy X-Ray", st['td_bold']), Paragraph("1-Click link to audit cloned strategy overfitting", st['td']), Paragraph("Check tracker (40%)", st['td'])],
    ]
    t_dep = Table(dep_data, colWidths=[130, 266, 120])
    t_dep.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#f8fafc')),
        ('LINEBELOW', (0,0), (-1,0), 0.75, colors.HexColor('#cbd5e1')),
        ('LINEBELOW', (0,1), (-1,-1), 0.4, colors.HexColor('#e2e8f0')),
        ('LINEABOVE', (0,0), (-1,0), 0.75, colors.HexColor('#cbd5e1')),
        ('TOPPADDING', (0,0), (-1,-1), 4.0),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4.0),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
    ]))
    story.append(t_dep)
    story.append(Spacer(1, 8))
    
    story.append(Paragraph("Step 0: decisions", st['h2']))
    
    dec_data = [
        [Paragraph("#", st['th']), Paragraph("Decision", st['th']), Paragraph("Recommendation", st['th']), Paragraph("Why", st['th'])],
        [Paragraph("1", st['td_center']), Paragraph("Template classification & legal status (D-1)", st['td_bold']), Paragraph("Designated as Open Academic & Community Research Baselines with M33 disclaimer", st['td']), Paragraph("Avoids unregistered investment adviser (SEBI IA/RA) liability", st['td'])],
        [Paragraph("2", st['td_center']), Paragraph("Mandatory Parameter Customization Rule (D-2)", st['td_bold']), Paragraph("Users must modify at least one baseline parameter before arming live execution", st['td']), Paragraph("Proves sole client algorithmic authorship under SEBI guidelines", st['td'])],
        [Paragraph("3", st['td_center']), Paragraph("Template immutability & storage (D-3)", st['td_bold']), Paragraph("System templates stored in dedicated seed table with immutable UUIDs and read-only access", st['td']), Paragraph("Guarantees version lineage across user clones", st['td'])],
        [Paragraph("4", st['td_center']), Paragraph("The 5 Core Indian Templates (D-4)", st['td_bold']), Paragraph("(1) NIFTY 9:20 Straddle, (2) Iron Condor, (3) VIX Mean-Reversion, (4) IT/Nasdaq pair, (5) Nifty 500 Momentum", st['td']), Paragraph("Matches Indian market liquidity and structural trading volume", st['td'])],
        [Paragraph("5", st['td_center']), Paragraph("Clone workflow (D-5)", st['td_bold']), Paragraph("Clone duplicates code and parameters into user's private workspace as Strategy Version 1", st['td']), Paragraph("Prevents accidental mutation of system baselines", st['td'])],
        [Paragraph("6", st['td_center']), Paragraph("Benchmark metrics on cards (D-6)", st['td_bold']), Paragraph("Display verified pre-calculated 3-year performance metrics (CAGR, MaxDD, Sharpe, DSR)", st['td']), Paragraph("Sets realistic expectations and showcases platform rigor", st['td'])],
    ]
    t_dec = Table(dec_data, colWidths=[20, 125, 215, 156])
    t_dec.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#f8fafc')),
        ('LINEBELOW', (0,0), (-1,0), 0.75, colors.HexColor('#cbd5e1')),
        ('LINEBELOW', (0,1), (-1,-1), 0.4, colors.HexColor('#e2e8f0')),
        ('LINEABOVE', (0,0), (-1,0), 0.75, colors.HexColor('#cbd5e1')),
        ('TOPPADDING', (0,0), (-1,-1), 3.8),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3.8),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
    ]))
    story.append(t_dec)
    
    # Strict PageBreak to Page 3
    story.append(PageBreak())
    
    # -------------------------------------------------------------
    # PAGE 3: Decision 7, Decision prose, Phase M48a (Tasks 1 to 3b)
    # -------------------------------------------------------------
    dec_cont = [
        [Paragraph("#", st['th']), Paragraph("Decision", st['th']), Paragraph("Recommendation", st['th']), Paragraph("Why", st['th'])],
        [Paragraph("7", st['td_center']), Paragraph("Wording", st['td_bold']), Paragraph("Zero buy/sell stock tips or guaranteed win-rate claims; M33 non-advisory disclaimer on all cards", st['td']), Paragraph("As the market plan and SEBI safe harbor require", st['td'])],
    ]
    t_dec_cont = Table(dec_cont, colWidths=[20, 125, 215, 156])
    t_dec_cont.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#f8fafc')),
        ('LINEBELOW', (0,0), (-1,0), 0.75, colors.HexColor('#cbd5e1')),
        ('LINEBELOW', (0,1), (-1,-1), 0.75, colors.HexColor('#cbd5e1')),
        ('LINEABOVE', (0,0), (-1,0), 0.75, colors.HexColor('#cbd5e1')),
        ('TOPPADDING', (0,0), (-1,-1), 4.0),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4.0),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
    ]))
    story.append(t_dec_cont)
    story.append(Spacer(1, 8))
    
    story.append(Paragraph("Before Step 1: read StrategyStudio.tsx and strategies_api.rs and record how strategies are loaded and edited, so the cloner integrates seamlessly into the existing workspace workflow.", st['body']))
    story.append(Paragraph("Decision 8, parameter schema & slider controls: each template defines a typed JSON schema (min, max, default, step, unit) enabling non-coding traders to adjust parameters via interactive UI sliders without syntax errors.", st['body']))
    story.append(Paragraph("Decision 9, lot size and strike grid alignment: all options templates automatically snap order quantities to NSE lot sizes (NIFTY 25, BANKNIFTY 15) and strike intervals (50 / 100 pts) based on the latest exchange contract master.", st['body']))
    story.append(Paragraph("Decision 10, backtest-to-scorecard bridge: every backtest run of a cloned template includes a 1-click button to launch M50 Strategy X-Ray, letting users inspect their true net return after STT and overfitting probability.", st['body']))
    story.append(Spacer(1, 6))
    
    story.append(Paragraph("Phase M48a: the 5 Indian strategy templates and registry", st['h2']))
    story.append(Paragraph("Goal: author and verify 5 production-grade Indian market templates in DSL/Rust with typed parameter schemas. Estimate: 2.5 weeks.", st['goal']))
    
    story.append(make_task_item("<b>Task 1. Template data model & database migration.</b> Creates strategy_templates table with fields for id, slug, name, category, description, code, default_params, parameter_schema, benchmark_metrics, and tags. Done when system seed migration populates the database and survives rollback drills.", st))
    story.append(make_task_item("<b>Task 2. Template 1: NIFTY 9:20 AM Short Straddle.</b> Implements intraday straddle: enters ATM CE and PE sell at 9:20 AM, sets individual 25% stop-loss per leg with trailing trigger, and squares off at 15:15 PM. Done when a backtest on 2024 NSE data executes with valid exit fills and cost deductions.", st))
    story.append(make_task_item("<b>Task 2b. Template 2: Weekly Expiry Iron Condor.</b> Delta-neutral defined-risk options structure: sells 20-delta Call and Put, buys 5-delta protective wings, and optimizes margin benefit. Done when multi-leg execution verifies negative delta sensitivity and bounded max loss in spectra-engine.", st))
    story.append(make_task_item("<b>Task 2c. Template 3: India VIX Mean-Reversion Spreads.</b> Volatility regime strategy: detects India VIX spikes above 20, enters OTM credit spreads, and exits as volatility mean-reverts. Done when regime trigger fires only in elevated VIX regimes verified by M7.", st))
    story.append(make_task_item("<b>Task 3. Template 4: Nifty IT vs. US Nasdaq Beta-Neutral Pair.</b> Cross-market statistical arbitrage: tests Engle-Granger cointegration between Nifty IT index and overnight Nasdaq-100 cues, trading z-score spread divergence. Done when hedge ratio dynamically updates and pairs trade executes without cash overdraft.", st))
    story.append(make_task_item("<b>Task 3b. Template 5: Nifty 500 Momentum + 200 EMA Filter.</b> Multi-asset trend-following rotation: ranks Nifty 500 equities by 6-month momentum, filters by 200-day EMA trend, and rebalances monthly into top 20 symbols. Done when universe filter selects correct constituents across monthly rebalances.", st))
    
    # Strict PageBreak to Page 4
    story.append(PageBreak())
    
    # -------------------------------------------------------------
    # PAGE 4: Task 4, Phase M48b, Phase M48c (Tasks 8 to 9b)
    # -------------------------------------------------------------
    story.append(make_task_item("<b>Task 4. Template validation and benchmark harness.</b> Automated tests in crates/spectra-backtest running each of the 5 templates against historical fixtures. Done when all 5 templates execute in under 2.0 seconds and return valid metrics with zero NaN values.", st))
    story.append(Paragraph("Done when: all 5 templates execute against historical data fixtures, produce verified equity curves, and pass automated CI sanity checks.", st['done_when']))
    story.append(Spacer(1, 6))
    
    story.append(Paragraph("Phase M48b: cloner API and Strategy Studio UI", st['h2']))
    story.append(Paragraph("Goal: a user browses the template library, previews parameters, and clones a template into their workspace with one click. Estimate: 2 weeks.", st['goal']))
    
    story.append(make_task_item("<b>Task 5. Template catalog and cloner API.</b> Endpoints GET /api/v1/strategy-templates (lists available templates with category filters) and POST /api/v1/strategy-templates/{id}/clone (creates a new strategy in the user's workspace with origin_template_id). Done when cloning a template creates a valid Strategy Version 1 in caller workspace.", st))
    story.append(make_task_item("<b>Task 5b. Workspace isolation & read-only protection.</b> System templates are immutable and cannot be edited, overwritten, or deleted by any tenant. Done when an authenticated user attempting a PUT/DELETE on a system template receives a 403 Forbidden.", st))
    story.append(make_task_item("<b>Task 6. Template Gallery modal & drawer.</b> Responsive UI modal in Strategy Studio (web/frontend/components/studio/TemplateGalleryModal.tsx) featuring category tabs (Intraday F&O, Positional Options, Statistical Arbitrage, Equity Momentum), search, and preview cards. Done when gallery displays all 5 templates with tags.", st))
    story.append(make_task_item("<b>Task 6b. Benchmark metrics display.</b> Each template card displays pre-calculated benchmark metrics: 3-Year CAGR, Max Drawdown, Sharpe Ratio, and Overfitting Grade. Done when cards render verified metrics with date range clearly stated.", st))
    story.append(make_task_item("<b>Task 7. Interactive Parameter Slider Panel.</b> Renders UI slider and input controls in Strategy Studio based on the template's parameter_schema. Done when adjusting a slider updates the strategy parameter state without requiring manual code edits.", st))
    story.append(make_task_item("<b>Task 7b. 'Clone to Studio' 1-click action.</b> Clicking 'Clone' on a card copies the strategy, closes the modal, populates the Monaco editor, and highlights the 'Run Backtest' button. Done when a user clicks clone and can run a backtest in under 3 seconds.", st))
    story.append(Paragraph("Done when: a user can browse templates in Studio, clone any of the 5 strategies into their workspace, adjust parameters via sliders, and run a backtest.", st['done_when']))
    story.append(Spacer(1, 6))
    
    story.append(Paragraph("Phase M48c: SEBI safe harbor gates and checks", st['h2']))
    story.append(Paragraph("Goal: enforce the mandatory customization rule, review all wording for regulatory safety, and ensure multi-tenant security. Estimate: 1.5 weeks.", st['goal']))
    
    story.append(make_task_item("<b>Task 8. Mandatory Parameter Customization Gate.</b> Order arming validator checks whether the strategy's active parameters are identical to the baseline system defaults. If unchanged, the execution modal prevents arming and prompts: 'SEBI Compliance: Customize at least one parameter before live arming.' Done when an unedited template cannot be armed.", st))
    story.append(make_task_item("<b>Task 8b. Parameter mutation audit trail.</b> The system logs which parameters were modified by the user, providing an immutable audit record of client algorithmic authorship. Done when the execution payload records the parameter diff against the system baseline.", st))
    story.append(make_task_item("<b>Task 9. Non-advisory wording review.</b> Exhaustive review of all template titles, descriptions, code comments, and UI text to ensure zero promissory or advisory wording (Decision 7). Done when the review finds zero instances of 'guaranteed', 'buy signal', 'target profit', or 'recommended trade'.", st))
    story.append(make_task_item("<b>Task 9b. Statutory disclaimer modal.</b> Every template clone action and backtest view displays the M33 statutory notice: 'Strategy templates are open academic and research baselines provided for quantitative modeling purposes only.' Done when counsel signs off wording under M33 gate.", st))
    
    # Strict PageBreak to Page 5
    story.append(PageBreak())
    
    # -------------------------------------------------------------
    # PAGE 5: Task 10, Done when, Build order and estimates
    # -------------------------------------------------------------
    story.append(make_task_item("<b>Task 10. Access tests.</b> Other workspaces get 404 on draft clones and private parameter variations, and 403 on system template mutation. Done when multi-tenant security tests run in CI.", st))
    story.append(Paragraph("Done when: the access tests, mandatory customization gate, and non-advisory wording review pass.", st['done_when']))
    story.append(Spacer(1, 14))
    
    story.append(Paragraph("Build order and estimates", st['h2']))
    
    build_data = [
        [Paragraph("Step", st['th']), Paragraph("Work", st['th']), Paragraph("Estimate", st['th']), Paragraph("Starts after", st['th'])],
        [Paragraph("1", st['td_center']), Paragraph("Decisions 1 to 10 confirmed", st['td_bold']), Paragraph("half a day", st['td']), Paragraph("M46 cost model in progress", st['td'])],
        [Paragraph("2", st['td_center']), Paragraph("Phase M48a, tasks 1 to 4, including 2b, 2c, 3b", st['td_bold']), Paragraph("2.5 weeks", st['td']), Paragraph("Step 1; M2 & M3 engine verified", st['td'])],
        [Paragraph("3", st['td_center']), Paragraph("Phase M48b, tasks 5 to 7, including 5b, 6b, 7b", st['td_bold']), Paragraph("2 weeks", st['td']), Paragraph("Step 2; StrategyStudio screen", st['td'])],
        [Paragraph("4", st['td_center']), Paragraph("Phase M48c, tasks 8 to 10, including 8b, 9b", st['td_bold']), Paragraph("1.5 weeks", st['td']), Paragraph("Step 3; M33 disclaimer gate", st['td'])],
    ]
    t_build = Table(build_data, colWidths=[32, 230, 84, 170])
    t_build.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#f8fafc')),
        ('LINEBELOW', (0,0), (-1,0), 0.75, colors.HexColor('#cbd5e1')),
        ('LINEBELOW', (0,1), (-1,-1), 0.4, colors.HexColor('#e2e8f0')),
        ('LINEABOVE', (0,0), (-1,0), 0.75, colors.HexColor('#cbd5e1')),
        ('TOPPADDING', (0,0), (-1,-1), 5.0),
        ('BOTTOMPADDING', (0,0), (-1,-1), 5.0),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
    ]))
    story.append(t_build)
    story.append(Spacer(1, 14))
    
    story.append(Paragraph("Estimates are for one developer and are to confirm after Step 2. The market research plan puts M48 in Phase E5, alongside M46 and M50.", st['body']))
    
    doc.build(story, canvasmaker=InstitutionalCanvas)
    print(f"Generated PDF: {filename}")

def main():
    target_repo = "/Users/amoghrgowda/Documents/spectralabs/M48_Strategy_Templates_Task_Plan.pdf"
    target_sl = "/Users/amoghrgowda/Documents/SL/Modules/M48 Strategy Templates and Cloner task plan.pdf"
    
    os.makedirs("/Users/amoghrgowda/Documents/SL/Modules", exist_ok=True)
    
    build_pdf(target_repo)
    shutil.copyfile(target_repo, target_sl)
    print(f"Synchronized to canonical reference: {target_sl}")
    
    # Verify page count
    doc = fitz.open(target_repo)
    print(f"Total Pages: {len(doc)}")
    assert len(doc) == 5, f"Expected strictly 5 pages, found {len(doc)}"
    print("Strict 5-page budget verified successfully!")

if __name__ == "__main__":
    main()
