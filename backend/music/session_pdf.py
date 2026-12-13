"""Fixed four-bar systems for the one-page performance chart."""

from io import BytesIO
from xml.sax.saxutils import escape

from reportlab.lib.pagesizes import A4, letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas
from reportlab.platypus import Flowable, Paragraph


def plain(value):
    return value.replace("♭", "b").replace("♯", "#").replace("—", "-").replace("→", ">")


class BarRow(Flowable):
    def __init__(self, bars, width, size, both):
        super().__init__()
        self.bars, self.width, self.size, self.both = bars, width, size, both
        self.cell_width = width / 4
        self.cues = []
        cue_style = ParagraphStyle("cue", fontName="Helvetica-Oblique", fontSize=8, leading=10)
        for bar in bars:
            p = Paragraph(escape(plain(bar["cue"])), cue_style)
            p.wrap(self.cell_width - 10, 1000)
            self.cues.append(p)
        self.cue_height = max((p.height for p in self.cues), default=0)
        self.dense = any(len(bar["events"]) > 2 for bar in bars)
        self.height = (
            max(
                size * (3.25 if both else 2.65),
                max((len(bar["events"]) * size * 1.3 for bar in bars if len(bar["events"]) > 2), default=0),
            )
            + 19
            + self.cue_height
        )
        self.valid = True
        for bar in bars:
            for event in bar["events"]:
                available = (
                    (self.cell_width - 20)
                    if len(bar["events"]) > 2
                    else (self.cell_width - 10) / max(1, len(bar["events"])) - 2
                )
                if stringWidth(plain(event["primary"]), "Helvetica-Bold", 10) > available:
                    self.valid = False
                if stringWidth(plain(event["secondary"]), "Helvetica", 8) > available:
                    self.valid = False
                if (
                    both
                    and len(bar["events"]) > 2
                    and (
                        stringWidth(plain(event["primary"]), "Helvetica-Bold", 10)
                        + stringWidth(plain(event["secondary"]), "Helvetica", 8)
                        + 4
                        > self.cell_width - 21
                    )
                ):
                    self.valid = False

    def wrap(self, width, height):
        return self.width, self.height

    def draw(self):
        c, size = self.canv, self.size
        c.setStrokeColorRGB(0, 0, 0)
        c.setFillColorRGB(0, 0, 0)
        c.setLineWidth(0.65)
        for index, (bar, cue) in enumerate(zip(self.bars, self.cues)):
            x = index * self.cell_width
            c.line(x, 3, x, self.height - 3)
            c.setFont("Helvetica", 7)
            c.drawString(
                x + 5,
                self.height - 11,
                str(bar["number"]) + ("  " + bar["meter"] if bar["meter"] else ""),
            )
            if bar.get("count"):
                c.setFont("Helvetica-Bold", 9)
                c.drawRightString(x + self.cell_width - 4, self.height - 11, f"{bar['count']} bars")
            if bar["changed"]:
                c.setLineWidth(1.6)
                c.rect(x + 1, 3, self.cell_width - 2, self.height - 6)
                c.setLineWidth(0.65)
                c.setFont("Helvetica-Bold", 7)
                c.drawRightString(x + self.cell_width - 5, self.height - 11, "ALT")
            count = max(1, len(bar["events"]))
            if count > 2:
                for j, event in enumerate(bar["events"]):
                    y = self.height - 23 - j * size * 1.3
                    c.setFont("Helvetica", 7)
                    c.drawString(x + 4, y, event["beat"])
                    primary = plain(event["primary"]) + (
                        "?" if event["uncertain"] and event["primary"] != "?" else ""
                    )
                    if self.both:
                        font_size = max(10, size)
                        secondary_width = stringWidth(plain(event["secondary"]), "Helvetica", 8)
                        while (
                            font_size > 10
                            and stringWidth(primary, "Helvetica-Bold", font_size) + secondary_width + 4
                            > self.cell_width - 21
                        ):
                            font_size -= 0.5
                        c.setFont("Helvetica-Bold", font_size)
                        c.drawString(x + 17, y, primary)
                        c.setFont("Helvetica", 8)
                        c.drawRightString(x + self.cell_width - 4, y, plain(event["secondary"]))
                    else:
                        c.setFont("Helvetica-Bold", max(10, size * 1.2))
                        c.drawCentredString(x + self.cell_width * 0.58, y, primary)
            else:
                for j, event in enumerate(bar["events"]):
                    center = x + 6 + (j + 0.5) * (self.cell_width - 12) / count
                    available = (self.cell_width - 12) / count - 2
                    font_size = size * 1.65
                    while (
                        font_size > 10
                        and stringWidth(plain(event["primary"]), "Helvetica-Bold", font_size) > available
                    ):
                        font_size -= 0.5
                    baseline = self.height - 11 - font_size
                    c.setFont("Helvetica-Bold", font_size)
                    c.drawCentredString(
                        center,
                        baseline,
                        plain(event["primary"])
                        + ("?" if event["uncertain"] and event["primary"] != "?" else ""),
                    )
                    if self.both and event["secondary"]:
                        small = min(10, size * 0.8)
                        while (
                            small > 8
                            and stringWidth(plain(event["secondary"]), "Helvetica", small) > available
                        ):
                            small -= 0.5
                        c.setFont("Helvetica", small)
                        c.drawCentredString(center, baseline - small - 3, plain(event["secondary"]))
                    if count > 1:
                        c.setFont("Helvetica", 7)
                        c.drawCentredString(center, self.cue_height + 7, event["beat"])
            if not bar["events"]:
                c.setFont("Helvetica", size * 1.4)
                c.drawCentredString(x + self.cell_width / 2, self.height / 2 - 3, "-")
            if bar["repeat_start"] or bar["repeat_end"]:
                rx = x + 3 if bar["repeat_start"] else x + self.cell_width - 3
                c.line(rx, 3, rx, self.height - 3)
                for dy in (-3, 3):
                    c.circle(
                        rx + (3 if bar["repeat_start"] else -3), self.height / 2 + dy, 1, fill=1, stroke=0
                    )
            if cue.height:
                cue.drawOn(c, x + 5, 4)
        c.line(len(self.bars) * self.cell_width, 3, len(self.bars) * self.cell_width, self.height - 3)
        # A split bar is spatially grouped; beat labels give its actual change positions.
        c.line(0, 3, len(self.bars) * self.cell_width, 3)


def render(project, data, paper, style, part_label):
    width, height = A4 if paper == "a4" else letter
    margin, gap = 32, 22
    for size in (14, 13, 12, 11, 10):
        for columns in (1, 2):
            body_style = ParagraphStyle(
                "body", fontName="Helvetica", fontSize=max(9, size * 0.8), leading=size, spaceAfter=5
            )
            heading_style = ParagraphStyle(
                "section",
                parent=body_style,
                fontName="Helvetica-Bold",
                fontSize=size + 1,
                leading=size + 5,
                spaceBefore=9,
            )
            title_style = ParagraphStyle(
                "title", parent=body_style, fontName="Helvetica-Bold", fontSize=20, leading=24
            )
            title = Paragraph(escape(project.title), title_style)
            meta = f"{project.key} {project.key_mode} | {project.meter.numerator}/{project.meter.denominator} | {project.bpm:g} BPM | {part_label}"
            if style != "chords":
                meta += f" | 1 = {data['reference']}"
            if project.composer:
                meta += " | " + project.composer
            header = Paragraph(escape(meta), body_style)
            roadmap = Paragraph(escape("ORDER  " + " > ".join(data["order"])), body_style)
            top = height - margin
            headers = []
            for p in (title, header, roadmap):
                _, extent = p.wrap(width - margin * 2, height)
                headers.append((p, margin, top - extent))
                top -= extent + 6
            column_width = (width - 2 * margin - gap * (columns - 1)) / columns
            available, col, used, placed, valid = top - margin - 28, 0, 0, [], True
            for index, part in enumerate(data["parts"]):
                flows = [
                    Paragraph(
                        escape(f"{index + 1:02}  {part['label']}  /  {part['length']} bars"), heading_style
                    )
                ]
                if part["lead_in"]:
                    flows.append(Paragraph(escape(part["lead_in"]), body_style))
                for system in part["systems"]:
                    if system["label"]:
                        label = plain(system["label"])
                        if system["alternate"]:
                            label += " / outlined bars change"
                        flows.append(Paragraph(escape(label), body_style))
                    flows.append(BarRow(system["bars"], column_width, size, style == "both"))
                extents = []
                for flow in flows:
                    if isinstance(flow, BarRow) and not flow.valid:
                        valid = False
                    before = getattr(flow, "spaceBefore", 0)
                    after = getattr(flow, "spaceAfter", 3)
                    extents.append((flow.wrap(column_width, height)[1], before, after))
                total = sum(sum(v) for v in extents)
                if used and used + total > available:
                    col += 1
                    used = 0
                if not valid or col >= columns or total > available:
                    break
                for flow, (extent, before, after) in zip(flows, extents):
                    placed.append((flow, margin + col * (column_width + gap), top - used - before - extent))
                    used += extent + before + after
            else:
                output = BytesIO()
                c = canvas.Canvas(output, pagesize=(width, height))
                c.setTitle(project.title + " - Session chart")
                for flow, x, y in headers + placed:
                    flow.drawOn(c, x, y)
                c.setFont("Helvetica", 7)
                c.drawString(
                    margin,
                    margin + 8,
                    "One cell = one bar unless a bar count is shown. Small numbers = beats. Outlined bars = changes.",
                )
                c.drawString(
                    margin,
                    margin - 2,
                    "Check ? and tentative harmony against the recording; cues and characteristic bass figures need rehearsal.",
                )
                c.save()
                return output.getvalue()
    raise ValueError(
        "This song cannot fit one page at a readable size. Choose a single notation style or export the full chart."
    )
