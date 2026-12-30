#!/usr/bin/env python3
"""
Upper Room DFW — Local PaddleOCR 3.0 Document Worker (PP-OCRv5 & PP-StructureV3)

Contract:
  python tools/ocr/urdfw_ocr.py --check
    -> JSON stdout: {"ok": true, "installed": true|false, "version": "...", "python": "..."}

  python tools/ocr/urdfw_ocr.py --input <file> --mode <raw|event|bulletin|directory> --lang <en|es>
    -> JSON stdout: {"ok": true, "engine": "paddleocr", "pipeline": "...", "text": "...", "markdown": "...", "blocks": [...], "confidence": 0.95}
"""
import argparse
import json
import os
import sys

# Suppress noisy framework logs on stdout so stdout stays pure JSON
os.environ.setdefault("DISABLE_MODEL_SOURCE_CHECK", "True")
os.environ.setdefault("FLAGS_call_stack_level", "0")


def emit(payload, code=0):
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()
    sys.exit(code)


def check_runtime():
    info = {
        "ok": True,
        "installed": False,
        "version": None,
        "python": sys.version.split()[0],
    }
    try:
        import paddleocr  # type: ignore

        info["installed"] = True
        info["version"] = getattr(paddleocr, "__version__", "3.x")
    except Exception as exc:
        info["reason"] = f"paddleocr not installed ({exc.__class__.__name__})"
    emit(info, 0)


def extract_lines_from_v3(res_obj):
    blocks = []
    confidences = []
    if isinstance(res_obj, dict):
        rec_texts = res_obj.get("rec_texts") or []
        rec_scores = res_obj.get("rec_scores") or []
        for idx, txt in enumerate(rec_texts):
            s = str(txt).strip()
            if not s:
                continue
            sc = float(rec_scores[idx]) if idx < len(rec_scores) else 0.9
            blocks.append({"text": s, "confidence": round(sc, 4)})
            confidences.append(sc)
    return blocks, confidences


def run_ocr(input_path, mode, lang):
    if not os.path.isfile(input_path):
        emit({"ok": False, "error": f"Input file not found: {input_path}"}, 2)

    try:
        import paddleocr  # type: ignore
    except Exception as exc:
        emit({"ok": False, "error": f"paddleocr unavailable: {exc}"}, 3)

    is_pdf = input_path.lower().endswith(".pdf")
    use_structure = (mode in ("bulletin", "directory") or is_pdf) and hasattr(paddleocr, "PPStructureV3")

    try:
        if use_structure:
            pipeline = paddleocr.PPStructureV3()
            results = pipeline.predict(input_path)
            md_parts = []
            text_parts = []
            blocks = []
            for item in results:
                if hasattr(item, "markdown") and isinstance(item.markdown, dict):
                    md_text = item.markdown.get("markdown_texts") or ""
                    if md_text:
                        md_parts.append(str(md_text))
                data = item.json if hasattr(item, "json") else (item if isinstance(item, dict) else {})
                if isinstance(data, dict):
                    inner = data.get("res", data)
                    b_list, _ = extract_lines_from_v3(inner)
                    blocks.extend(b_list)
                    text_parts.extend([b["text"] for b in b_list])
            markdown = "\n\n".join([p for p in md_parts if p.strip()]).strip()
            raw_text = "\n".join(text_parts).strip() or markdown
            emit({
                "ok": True,
                "engine": "paddleocr",
                "pipeline": "PP-StructureV3",
                "text": raw_text,
                "markdown": markdown or raw_text,
                "blocks": blocks[:200],
                "confidence": 0.94,
            })

        # Default fast PP-OCRv5 / PaddleOCR pipeline for images & flyers
        ocr_lang = "es" if str(lang).lower().startswith("es") else "en"
        engine = paddleocr.PaddleOCR(use_textline_orientation=True, lang=ocr_lang)
        if hasattr(engine, "predict"):
            results = engine.predict(input_path)
            blocks = []
            confs = []
            for item in results:
                data = item.json if hasattr(item, "json") else (item if isinstance(item, dict) else {})
                inner = data.get("res", data) if isinstance(data, dict) else {}
                b_list, c_list = extract_lines_from_v3(inner)
                blocks.extend(b_list)
                confs.extend(c_list)
        else:
            # PaddleOCR v2 fallback compatibility
            raw = engine.ocr(input_path, cls=True) or []
            blocks = []
            confs = []
            for page in raw:
                if not page:
                    continue
                for line in page:
                    if len(line) >= 2 and isinstance(line[1], (list, tuple)):
                        txt = str(line[1][0]).strip()
                        sc = float(line[1][1])
                        if txt:
                            blocks.append({"text": txt, "confidence": round(sc, 4)})
                            confs.append(sc)

        full_text = "\n".join([b["text"] for b in blocks]).strip()
        avg_conf = round(sum(confs) / len(confs), 4) if confs else 0.0
        emit({
            "ok": True,
            "engine": "paddleocr",
            "pipeline": "PP-OCRv5",
            "text": full_text,
            "markdown": full_text,
            "blocks": blocks[:200],
            "confidence": avg_conf,
        })
    except Exception as exc:
        emit({"ok": False, "error": f"PaddleOCR execution failed: {exc}"}, 4)


def main():
    parser = argparse.ArgumentParser(description="Upper Room DFW Local Document OCR Worker")
    parser.add_argument("--check", action="store_true", help="Check local paddleocr runtime status")
    parser.add_argument("--input", help="Path to local image or PDF file")
    parser.add_argument("--mode", default="raw", choices=["raw", "event", "bulletin", "directory"])
    parser.add_argument("--lang", default="en")
    args = parser.parse_args()

    if args.check:
        check_runtime()
    if not args.input:
        emit({"ok": False, "error": "--input path is required"}, 2)
    run_ocr(args.input, args.mode, args.lang)


if __name__ == "__main__":
    main()
