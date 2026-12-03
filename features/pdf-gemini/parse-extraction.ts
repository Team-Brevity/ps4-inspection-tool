export class ExtractionParseError extends Error {
  readonly raw: string;

  constructor(message: string, raw: string) {
    super(message);
    this.name = "ExtractionParseError";
    this.raw = raw;
  }
}

export type Box = [number, number, number, number];

export type Extraction = {
  floorplan: number[];
  component_drawings: {
    page: number;
    components: { name: string; bounding_box: Box }[];
  }[];
  component_details: {
    page: number;
    details: { components: string[]; bounding_box: Box }[];
  }[];
};

export function parseExtraction(text: string): Extraction {
  const source = unwrapFence(text.trim());
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    throw new ExtractionParseError("Gemini did not return JSON.", text);
  }

  try {
    return readExtraction(value);
  } catch (caught) {
    const message =
      caught instanceof Error
        ? caught.message
        : "Gemini did not return the extraction object.";
    throw new ExtractionParseError(message, text);
  }
}

function unwrapFence(text: string): string {
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  return match ? match[1].trim() : text;
}

function readExtraction(value: unknown): Extraction {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Gemini did not return the extraction object.");
  }
  const record = value as Record<string, unknown>;
  return {
    floorplan: readPages(record.floorplan),
    component_drawings: readDrawings(record.component_drawings),
    component_details: readDetails(record.component_details),
  };
}

function readPages(value: unknown): number[] {
  if (!Array.isArray(value)) {
    throw new Error("Missing floorplan.");
  }
  return value.map((page) => readPage(page));
}

function readPage(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Error("Page must be an integer.");
  }
  return value;
}

function readNames(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new Error("A detail has no components.");
  }
  return value.map((name) => {
    if (typeof name !== "string" || name.trim() === "") {
      throw new Error("A detail component name is empty.");
    }
    return name;
  });
}

function readBox(value: unknown): Box {
  if (
    !Array.isArray(value) ||
    value.length !== 4 ||
    value.some((item) => typeof item !== "number")
  ) {
    throw new Error("Bounding box must be four numbers.");
  }
  return [value[0], value[1], value[2], value[3]];
}

function readDrawings(value: unknown): Extraction["component_drawings"] {
  if (!Array.isArray(value)) {
    throw new Error("Missing component_drawings.");
  }
  return value.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error("Missing component_drawings.");
    }
    const record = item as Record<string, unknown>;
    if (!Array.isArray(record.components)) {
      throw new Error("Missing component_drawings.");
    }
    return {
      page: readPage(record.page),
      components: record.components.map((component) => {
        if (
          !component ||
          typeof component !== "object" ||
          Array.isArray(component)
        ) {
          throw new Error("A drawing has no name.");
        }
        const drawing = component as Record<string, unknown>;
        if (typeof drawing.name !== "string" || drawing.name.trim() === "") {
          throw new Error("A drawing has no name.");
        }
        return {
          name: drawing.name,
          bounding_box: readBox(drawing.bounding_box),
        };
      }),
    };
  });
}

function readDetails(value: unknown): Extraction["component_details"] {
  if (!Array.isArray(value)) {
    throw new Error("Missing component_details.");
  }
  return value.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error("Missing component_details.");
    }
    const record = item as Record<string, unknown>;
    if (!Array.isArray(record.details)) {
      throw new Error("Missing component_details.");
    }
    return {
      page: readPage(record.page),
      details: record.details.map((detail) => {
        if (!detail || typeof detail !== "object" || Array.isArray(detail)) {
          throw new Error("Bounding box must be four numbers.");
        }
        const box = detail as Record<string, unknown>;
        return {
          components: readNames(box.components),
          bounding_box: readBox(box.bounding_box),
        };
      }),
    };
  });
}
