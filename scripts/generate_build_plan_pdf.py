#!/usr/bin/env python3
"""
SpectraLabs Markdown to Publication-Grade PDF Generator
Converts:
1. docs/SpectraLabs_Build_Plan.md -> SpectraLabs_Engineering_Build_Plan.pdf
2. docs/SpectraLabs_Startup_Master_Build_Plan.md -> SpectraLabs_Startup_Master_Build_Plan.pdf
Outputs to repository root and syncs directly to ~/Downloads.
"""

import os, sys, re, shutil
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, HRFlowable, Preformatted
)
from reportlab.pdfgen import canvas

PAGE_WIDTH, PAGE_HEIGHT = letter
MARGIN = 38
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
        self.setFont("Helvetica", 7.5)
        self.setFillColor(colors.HexColor("#64748b"))
        doc_title = getattr(self, 'doc_title', "SpectraLabs Platform Documentation")
        
        # Header (pages > 1)
        if self._pageNumber > 1:
            self.drawString(MARGIN, PAGE_HEIGHT - 26, doc_title)
            self.setStrokeColor(colors.HexColor("#e2e8f0"))
            self.setLineWidth(0.5)
            self.line(MARGIN, PAGE_HEIGHT - 30, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 30)
            
        # Footer (all pages)
        self.setStrokeColor(colors.HexColor("#e2e8f0"))
        self.setLineWidth(0.5)
        self.line(MARGIN, 34, PAGE_WIDTH - MARGIN, 34)
        self.drawString(MARGIN, 24, "SpectraLabs-Team/SpectraLabs · Commit 29e8666 on origin/main · Confidential")
        page_text = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(PAGE_WIDTH - MARGIN, 24, page_text)
        self.restoreState()

def clean_inline_markdown(text):
    if not text:
        return ""
    # Replace Rupee symbol with Rs. to prevent ReportLab tofu black box
    text = text.replace("₹", "Rs. ")
    # Replace XML special characters
    text = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    # Restore tags we support
    text = text.replace("&lt;b&gt;", "<b>").replace("&lt;/b&gt;", "</b>")
    text = text.replace("&lt;i&gt;", "<i>").replace("&lt;/i&gt;", "</i>")
    
    # Bold **text**
    text = re.sub(r'\*\*(.*?)\*\*', r'<b>\1</b>', text)
    # Italic *text* or _text_
    text = re.sub(r'(?<!\*)\*(?!\*)(.*?)(?<!\*)\*(?!\*)', r'<i>\1</i>', text)
    # Code `code`
    text = re.sub(r'`(.*?)`', r'<font name="Courier" color="#0f172a"><b>\1</b></font>', text)
    # Links [label](url) -> label
    text = re.sub(r'\[(.*?)\]\(.*?\)', r'<font color="#2563eb"><u>\1</u></font>', text)
    return text

def parse_markdown_to_flowables(md_path, doc_title):
    with open(md_path, 'r', encoding='utf-8') as f:
        lines = f.readlines()

    styles = getSampleStyleSheet()
    
    title_style = ParagraphStyle(
        'DocTitle', parent=styles['Normal'],
        fontName='Helvetica-Bold', fontSize=18, leading=22,
        textColor=colors.HexColor('#0f172a'), spaceAfter=4
    )
    subtitle_style = ParagraphStyle(
        'DocSubtitle', parent=styles['Normal'],
        fontName='Helvetica', fontSize=8.5, leading=12,
        textColor=colors.HexColor('#475569'), spaceAfter=10
    )
    h1_style = ParagraphStyle(
        'DocH1', parent=styles['Normal'],
        fontName='Helvetica-Bold', fontSize=13, leading=16,
        textColor=colors.HexColor('#1e40af'), spaceBefore=12, spaceAfter=5,
        keepWithNext=True
    )
    h2_style = ParagraphStyle(
        'DocH2', parent=styles['Normal'],
        fontName='Helvetica-Bold', fontSize=10.5, leading=13.5,
        textColor=colors.HexColor('#0f172a'), spaceBefore=9, spaceAfter=4,
        keepWithNext=True
    )
    h3_style = ParagraphStyle(
        'DocH3', parent=styles['Normal'],
        fontName='Helvetica-Bold', fontSize=9, leading=11.5,
        textColor=colors.HexColor('#334155'), spaceBefore=6, spaceAfter=3,
        keepWithNext=True
    )
    body_style = ParagraphStyle(
        'DocBody', parent=styles['Normal'],
        fontName='Helvetica', fontSize=7.5, leading=10.5,
        textColor=colors.HexColor('#334155'), spaceAfter=4
    )
    bullet_style = ParagraphStyle(
        'DocBullet', parent=styles['Normal'],
        fontName='Helvetica', fontSize=7.5, leading=10,
        textColor=colors.HexColor('#334155'), spaceAfter=2.5,
        leftIndent=12, bulletIndent=4
    )
    code_style = ParagraphStyle(
        'DocCode', parent=styles['Normal'],
        fontName='Courier', fontSize=6.5, leading=8.5,
        textColor=colors.HexColor('#0f172a')
    )
    table_header_style = ParagraphStyle(
        'TableHeader', parent=styles['Normal'],
        fontName='Helvetica-Bold', fontSize=7, leading=9,
        textColor=colors.white
    )
    table_cell_style = ParagraphStyle(
        'TableCell', parent=styles['Normal'],
        fontName='Helvetica', fontSize=6.5, leading=8.5,
        textColor=colors.HexColor('#1e293b')
    )
    callout_style = ParagraphStyle(
        'DocCallout', parent=styles['Normal'],
        fontName='Helvetica-Oblique', fontSize=7.5, leading=10.5,
        textColor=colors.HexColor('#1e293b')
    )

    flowables = []
    in_code_block = False
    code_lines = []
    in_table = False
    table_lines = []
    in_mermaid = False
    
    i = 0
    n = len(lines)
    while i < n:
        raw_line = lines[i].rstrip('\r\n')
        line = raw_line.strip()
        
        # Check code blocks
        if line.startswith("```"):
            if not in_code_block:
                in_code_block = True
                code_lines = []
                if "mermaid" in line:
                    in_mermaid = True
                else:
                    in_mermaid = False
                i += 1
                continue
            else:
                in_code_block = False
                if not in_mermaid and code_lines:
                    # Render code block in background box
                    code_text = "\n".join(code_lines).replace("₹", "Rs. ")
                    # If very long, slice or use Preformatted
                    pre = Preformatted(code_text, code_style)
                    code_table = Table([[pre]], colWidths=[PRINTABLE_WIDTH])
                    code_table.setStyle(TableStyle([
                        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#f8fafc')),
                        ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
                        ('TOPPADDING', (0,0), (-1,-1), 4),
                        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
                        ('LEFTPADDING', (0,0), (-1,-1), 6),
                        ('RIGHTPADDING', (0,0), (-1,-1), 6),
                    ]))
                    flowables.append(Spacer(1, 3))
                    flowables.append(code_table)
                    flowables.append(Spacer(1, 4))
                in_mermaid = False
                i += 1
                continue

        if in_code_block:
            code_lines.append(raw_line)
            i += 1
            continue

        # Check tables
        if line.startswith("|") and line.endswith("|"):
            table_lines.append(line)
            i += 1
            # Check if next line is also table
            if i < n and lines[i].strip().startswith("|") and lines[i].strip().endswith("|"):
                continue
            else:
                # Render table
                if len(table_lines) >= 2:
                    header_line = table_lines[0]
                    # Filter out separator line |:---|:---|
                    data_lines = [l for l in table_lines[1:] if not re.match(r'^\|[\s\-:|]+\|$', l)]
                    
                    headers = [c.strip() for c in header_line.strip('|').split('|')]
                    num_cols = len(headers)
                    if num_cols > 0:
                        # Compute column widths
                        col_w = PRINTABLE_WIDTH / num_cols
                        # Build table data
                        table_data = []
                        hdr_row = [Paragraph(clean_inline_markdown(h), table_header_style) for h in headers]
                        table_data.append(hdr_row)
                        
                        for row_l in data_lines:
                            cols = [c.strip() for c in row_l.strip('|').split('|')]
                            # Pad or trim cols
                            while len(cols) < num_cols:
                                cols.append("")
                            cols = cols[:num_cols]
                            row_cells = [Paragraph(clean_inline_markdown(c), table_cell_style) for c in cols]
                            table_data.append(row_cells)
                            
                        t = Table(table_data, colWidths=[col_w]*num_cols)
                        t_style = [
                            ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#0f172a')),
                            ('TEXTCOLOR', (0,0), (-1,0), colors.white),
                            ('ALIGN', (0,0), (-1,-1), 'LEFT'),
                            ('VALIGN', (0,0), (-1,-1), 'TOP'),
                            ('TOPPADDING', (0,0), (-1,-1), 2.5),
                            ('BOTTOMPADDING', (0,0), (-1,-1), 2.5),
                            ('LEFTPADDING', (0,0), (-1,-1), 3),
                            ('RIGHTPADDING', (0,0), (-1,-1), 3),
                            ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
                        ]
                        for r_idx in range(1, len(table_data)):
                            bg = colors.HexColor('#ffffff') if r_idx % 2 == 1 else colors.HexColor('#f8fafc')
                            t_style.append(('BACKGROUND', (0, r_idx), (-1, r_idx), bg))
                        t.setStyle(TableStyle(t_style))
                        flowables.append(Spacer(1, 4))
                        flowables.append(t)
                        flowables.append(Spacer(1, 5))
                table_lines = []
                continue

        # Check callouts (> [!NOTE] or > )
        if line.startswith(">"):
            callout_text = re.sub(r'^>\s*(\[!.*?\])?\s*', '', line)
            clean_callout = clean_inline_markdown(callout_text)
            c_p = Paragraph(clean_callout, callout_style)
            c_table = Table([[c_p]], colWidths=[PRINTABLE_WIDTH])
            c_table.setStyle(TableStyle([
                ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#f1f5f9')),
                ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor('#94a3b8')),
                ('LINEBEFORE', (0,0), (0,-1), 3, colors.HexColor('#2563eb')),
                ('TOPPADDING', (0,0), (-1,-1), 4),
                ('BOTTOMPADDING', (0,0), (-1,-1), 4),
                ('LEFTPADDING', (0,0), (-1,-1), 8),
                ('RIGHTPADDING', (0,0), (-1,-1), 8),
            ]))
            flowables.append(Spacer(1, 3))
            flowables.append(c_table)
            flowables.append(Spacer(1, 4))
            i += 1
            continue

        # Check Horizontal Rule
        if line.startswith("---") or line.startswith("***"):
            flowables.append(Spacer(1, 3))
            flowables.append(HRFlowable(width="100%", thickness=0.5, color=colors.HexColor('#e2e8f0'), spaceAfter=5, spaceBefore=3))
            i += 1
            continue

        # Check Headers
        if line.startswith("# "):
            title_text = clean_inline_markdown(line[2:].strip())
            flowables.append(Paragraph(title_text, title_style))
            i += 1
            continue
        elif line.startswith("## "):
            h1_text = clean_inline_markdown(line[3:].strip())
            flowables.append(Paragraph(h1_text, h1_style))
            i += 1
            continue
        elif line.startswith("### "):
            h2_text = clean_inline_markdown(line[4:].strip())
            flowables.append(Paragraph(h2_text, h2_style))
            i += 1
            continue
        elif line.startswith("#### "):
            h3_text = clean_inline_markdown(line[5:].strip())
            flowables.append(Paragraph(h3_text, h3_style))
            i += 1
            continue

        # Check Bullet list
        if line.startswith("- ") or line.startswith("* ") or re.match(r'^\d+\.\s+', line):
            raw_content = re.sub(r'^(-\s+|\*\s+|\d+\.\s+)', '', line)
            clean_b = "&bull; " + clean_inline_markdown(raw_content)
            flowables.append(Paragraph(clean_b, bullet_style))
            i += 1
            continue

        # Regular prose paragraph
        if line:
            clean_p = clean_inline_markdown(line)
            flowables.append(Paragraph(clean_p, body_style))
        else:
            flowables.append(Spacer(1, 3))
            
        i += 1

    return flowables

def build_pdf(md_path, output_pdf, title, doc_title_header):
    print(f"Building {output_pdf} from {md_path}...")
    doc = SimpleDocTemplate(
        output_pdf,
        pagesize=letter,
        leftMargin=MARGIN,
        rightMargin=MARGIN,
        topMargin=36,
        bottomMargin=36
    )
    
    flowables = parse_markdown_to_flowables(md_path, doc_title_header)
    
    def make_canvas(*args, **kwargs):
        c = NumberedCanvas(*args, **kwargs)
        c.doc_title = doc_title_header
        return c

    doc.build(flowables, canvasmaker=make_canvas)
    print(f"Successfully generated {output_pdf} ({os.path.getsize(output_pdf)} bytes)")

def main():
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    downloads_dir = os.path.expanduser("~/Downloads")

    # 1. Engineering Build Plan PDF
    build_plan_md = os.path.join(repo_root, "docs", "SpectraLabs_Build_Plan.md")
    build_plan_pdf_root = os.path.join(repo_root, "SpectraLabs_Engineering_Build_Plan.pdf")
    build_plan_pdf_dl = os.path.join(downloads_dir, "SpectraLabs - Engineering Build Plan.pdf")

    if os.path.exists(build_plan_md):
        build_pdf(
            build_plan_md,
            build_plan_pdf_root,
            "SpectraLabs — Engineering Build Plan",
            "SpectraLabs — Engineering Build Plan & Implementation Guide"
        )
        shutil.copyfile(build_plan_pdf_root, build_plan_pdf_dl)
        print(f"Synced to {build_plan_pdf_dl}")

    # 2. Startup Master Build Plan PDF (20+ Pages)
    startup_plan_md = os.path.join(repo_root, "docs", "SpectraLabs_Startup_Master_Build_Plan.md")
    startup_plan_pdf_root = os.path.join(repo_root, "SpectraLabs_Startup_Master_Build_Plan.pdf")
    startup_plan_pdf_dl = os.path.join(downloads_dir, "SpectraLabs - Startup Master Build Plan.pdf")

    if os.path.exists(startup_plan_md):
        build_pdf(
            startup_plan_md,
            startup_plan_pdf_root,
            "SpectraLabs — Master Startup Build Plan & Operational Playbook",
            "SpectraLabs — Master Startup Build Plan & Operational Playbook"
        )
        shutil.copyfile(startup_plan_pdf_root, startup_plan_pdf_dl)
        print(f"Synced to {startup_plan_pdf_dl}")

if __name__ == '__main__':
    main()
