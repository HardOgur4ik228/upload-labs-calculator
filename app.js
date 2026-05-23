(function () {
  const {
    useCallback,
    useEffect,
    useMemo,
    useState,
  } = React;

  const {
    ReactFlow,
    Background,
    Controls,
    MiniMap,
    MarkerType,
    Panel,
  } = window.ReactFlow;

  const DEFAULT_SCHEMATIC = `windows = [
  {
    id = "input_assets"
    title = "Input Assets"
    type = "source"
    outputs_id = ["cleaner", "metadata"]
  },
  {
    id = "cleaner"
    title = "Cleaner"
    type = "processor"
    outputs_id = ["encoder"]
  },
  {
    id = "metadata"
    title = "Metadata Extractor"
    type = "processor"
    outputs_id = ["encoder"]
  },
  {
    id = "encoder"
    title = "Adaptive Encoder"
    type = "processor"
    outputs_id = ["publish"]
  },
  {
    id = "publish"
    title = "Publish"
    type = "output"
    outputs_id = []
  }
]

connectors = {
  "input_assets:cleaner" = "normalized upload"
  "input_assets:metadata" = "descriptor stream"
  "cleaner:encoder" = "prepared media"
  "metadata:encoder" = "enrichment"
  "encoder:publish" = "render package"
}`;

  function splitTopLevelEntries(source) {
    const entries = [];
    let buffer = "";
    let depth = 0;
    let inString = false;
    let stringQuote = "";

    for (let index = 0; index < source.length; index += 1) {
      const char = source[index];
      const prev = source[index - 1];

      if ((char === "\"" || char === "'") && prev !== "\\") {
        if (!inString) {
          inString = true;
          stringQuote = char;
        } else if (stringQuote === char) {
          inString = false;
          stringQuote = "";
        }
      }

      if (!inString) {
        if (char === "[" || char === "{") {
          depth += 1;
        } else if (char === "]" || char === "}") {
          depth -= 1;
        }
      }

      if (char === "," && depth === 0 && !inString) {
        if (buffer.trim()) {
          entries.push(buffer.trim());
        }
        buffer = "";
        continue;
      }

      buffer += char;
    }

    if (buffer.trim()) {
      entries.push(buffer.trim());
    }

    return entries;
  }

  function extractBlock(source, blockName, openChar, closeChar) {
    const marker = `${blockName}`;
    const startIndex = source.indexOf(marker);
    if (startIndex === -1) {
      return "";
    }

    const openIndex = source.indexOf(openChar, startIndex);
    if (openIndex === -1) {
      return "";
    }

    let depth = 0;
    let inString = false;
    let stringQuote = "";

    for (let index = openIndex; index < source.length; index += 1) {
      const char = source[index];
      const prev = source[index - 1];

      if ((char === "\"" || char === "'") && prev !== "\\") {
        if (!inString) {
          inString = true;
          stringQuote = char;
        } else if (stringQuote === char) {
          inString = false;
          stringQuote = "";
        }
      }

      if (inString) {
        continue;
      }

      if (char === openChar) {
        depth += 1;
      } else if (char === closeChar) {
        depth -= 1;
        if (depth === 0) {
          return source.slice(openIndex + 1, index);
        }
      }
    }

    return "";
  }

  function parseStringValue(rawValue) {
    const value = rawValue.trim();
    if (
      (value.startsWith("\"") && value.endsWith("\"")) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      return value.slice(1, -1);
    }
    return value;
  }

  function parseArrayValue(rawValue) {
    const trimmed = rawValue.trim();
    if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) {
      return [];
    }
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) {
      return [];
    }
    return splitTopLevelEntries(inner).map(parseStringValue);
  }

  function parseWindowBlock(windowSource) {
    const body = windowSource.trim().replace(/^\{/, "").replace(/\}$/, "");
    const fields = {};

    body
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .forEach((line) => {
        const match = line.match(/^([a-zA-Z0-9_]+)\s*=\s*(.+)$/);
        if (!match) {
          return;
        }

        const [, key, rawValue] = match;
        if (rawValue.trim().startsWith("[")) {
          fields[key] = parseArrayValue(rawValue);
        } else {
          fields[key] = parseStringValue(rawValue);
        }
      });

    return {
      id: fields.id || `window_${Math.random().toString(36).slice(2, 8)}`,
      title: fields.title || fields.id || "Untitled Window",
      type: fields.type || "processor",
      outputs_id: Array.isArray(fields.outputs_id) ? fields.outputs_id : [],
      raw: fields,
    };
  }

  function parseConnectorsBlock(connectorsSource) {
    const connectors = {};

    connectorsSource
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/,$/, ""))
      .filter(Boolean)
      .forEach((line) => {
        const match = line.match(/^["']([^"']+)["']\s*=\s*(.+)$/);
        if (!match) {
          return;
        }

        const [, key, rawValue] = match;
        connectors[key] = parseStringValue(rawValue);
      });

    return connectors;
  }

  function parseUploadLabsSchematic(input) {
    const windowsSource = extractBlock(input, "windows", "[", "]");
    const connectorsSource = extractBlock(input, "connectors", "{", "}");

    if (!windowsSource.trim()) {
      throw new Error("Unable to find `windows = []` block in schematic.");
    }

    const windowBlocks = windowsSource.match(/\{[\s\S]*?\}/g) || [];
    const windows = windowBlocks.map(parseWindowBlock);
    const connectors = connectorsSource ? parseConnectorsBlock(connectorsSource) : {};

    return {
      windows,
      connectors,
      outputs_id: windows.flatMap((windowItem) => windowItem.outputs_id || []),
    };
  }

  function buildGraph(parsed) {
    const { windows, connectors } = parsed;
    const columnMap = new Map();
    const incomingCount = new Map();

    windows.forEach((windowItem) => {
      incomingCount.set(windowItem.id, 0);
    });

    windows.forEach((windowItem) => {
      (windowItem.outputs_id || []).forEach((targetId) => {
        incomingCount.set(targetId, (incomingCount.get(targetId) || 0) + 1);
      });
    });

    const queue = [];
    windows.forEach((windowItem) => {
      if ((incomingCount.get(windowItem.id) || 0) === 0) {
        queue.push(windowItem.id);
        columnMap.set(windowItem.id, 0);
      }
    });

    while (queue.length > 0) {
      const currentId = queue.shift();
      const currentWindow = windows.find((item) => item.id === currentId);
      if (!currentWindow) {
        continue;
      }

      (currentWindow.outputs_id || []).forEach((targetId) => {
        const nextColumn = (columnMap.get(currentId) || 0) + 1;
        columnMap.set(targetId, Math.max(columnMap.get(targetId) || 0, nextColumn));
        incomingCount.set(targetId, (incomingCount.get(targetId) || 1) - 1);
        if ((incomingCount.get(targetId) || 0) === 0) {
          queue.push(targetId);
        }
      });
    }

    windows.forEach((windowItem) => {
      if (!columnMap.has(windowItem.id)) {
        columnMap.set(windowItem.id, 0);
      }
    });

    const groupedByColumn = new Map();
    windows.forEach((windowItem) => {
      const column = columnMap.get(windowItem.id) || 0;
      const bucket = groupedByColumn.get(column) || [];
      bucket.push(windowItem);
      groupedByColumn.set(column, bucket);
    });

    const nodes = [];
    Array.from(groupedByColumn.entries())
      .sort((left, right) => left[0] - right[0])
      .forEach(([column, items]) => {
        items.forEach((windowItem, row) => {
          nodes.push({
            id: windowItem.id,
            position: {
              x: 120 + column * 320,
              y: 120 + row * 190,
            },
            data: {
              label: windowItem.title,
              type: windowItem.type,
              meta: [
                `id: ${windowItem.id}`,
                `outputs: ${(windowItem.outputs_id || []).join(", ") || "none"}`,
              ].join("\n"),
            },
            type: "default",
            draggable: true,
          });
        });
      });

    const edges = [];
    windows.forEach((windowItem) => {
      (windowItem.outputs_id || []).forEach((targetId, index) => {
        const connectorKey = `${windowItem.id}:${targetId}`;
        edges.push({
          id: `${windowItem.id}-${targetId}-${index}`,
          source: windowItem.id,
          target: targetId,
          label: connectors[connectorKey] || "",
          animated: true,
          type: "smoothstep",
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: "#ff7a45",
          },
          style: {
            stroke: "#ff7a45",
          },
          labelStyle: {
            fill: "#cfd6ea",
            fontSize: 12,
            fontWeight: 600,
          },
          labelBgPadding: [8, 4],
          labelBgBorderRadius: 8,
          labelBgStyle: {
            fill: "rgba(10, 12, 18, 0.82)",
            color: "#cfd6ea",
          },
        });
      });
    });

    return { nodes, edges };
  }

  function GraphNode(props) {
    const { data } = props;
    return React.createElement(
      "div",
      { className: "graph-node" },
      React.createElement("h3", { className: "graph-node__title" }, data.label),
      React.createElement("span", { className: "graph-node__type" }, data.type),
      React.createElement("div", { className: "graph-node__meta" }, data.meta)
    );
  }

  function App() {
    const [schematic, setSchematic] = useState(DEFAULT_SCHEMATIC);
    const [graph, setGraph] = useState(() => buildGraph(parseUploadLabsSchematic(DEFAULT_SCHEMATIC)));
    const [error, setError] = useState("");
    const [flowInstance, setFlowInstance] = useState(null);

    const nodeTypes = useMemo(() => ({ default: GraphNode }), []);

    const loadSchematic = useCallback(() => {
      try {
        const parsed = parseUploadLabsSchematic(schematic);
        setGraph(buildGraph(parsed));
        setError("");
      } catch (loadError) {
        setError(loadError.message || "Failed to parse schematic.");
      }
    }, [schematic]);

    const clearSchematic = useCallback(() => {
      setSchematic("");
      setGraph({ nodes: [], edges: [] });
      setError("");
    }, []);

    useEffect(() => {
      loadSchematic();
    }, []);

    useEffect(() => {
      if (!flowInstance) {
        return;
      }

      window.requestAnimationFrame(() => {
        flowInstance.fitView({ padding: 0.18, duration: 500 });
      });
    }, [flowInstance, graph]);

    return React.createElement(
      "div",
      { className: "app-shell" },
      React.createElement(
        "div",
        { className: "control-panel" },
        React.createElement(
          "div",
          { className: "panel-header" },
          React.createElement(
            "div",
            null,
            React.createElement("h1", { className: "panel-title" }, "Upload Labs Planner"),
            React.createElement(
              "p",
              { className: "panel-subtitle" },
              "Paste Upload Labs schematic, load it, and inspect the generated node graph with pan, zoom, minimap, and draggable nodes."
            )
          ),
          React.createElement("div", { className: "badge" }, "Visualizer")
        ),
        React.createElement("textarea", {
          value: schematic,
          onChange: (event) => setSchematic(event.target.value),
          placeholder: "Paste schematic here...",
          spellCheck: false,
        }),
        React.createElement(
          "div",
          { className: "actions" },
          React.createElement(
            "button",
            {
              className: "button button-primary",
              type: "button",
              onClick: loadSchematic,
            },
            "Load Schematic"
          ),
          React.createElement(
            "button",
            {
              className: "button button-secondary",
              type: "button",
              onClick: clearSchematic,
            },
            "Clear"
          )
        ),
        React.createElement(
          "div",
          { className: "status" },
          React.createElement(
            "span",
            null,
            "Nodes: ",
            React.createElement("strong", null, String(graph.nodes.length)),
            " | Edges: ",
            React.createElement("strong", null, String(graph.edges.length))
          ),
          error ? React.createElement("span", { className: "error" }, error) : React.createElement("span", null, "Auto graph rendering ready")
        )
      ),
      React.createElement(
        "div",
        { className: "canvas-wrap" },
        React.createElement(
          ReactFlow,
          {
            nodes: graph.nodes,
            edges: graph.edges,
            nodeTypes,
            fitView: true,
            minZoom: 0.2,
            maxZoom: 1.8,
            defaultEdgeOptions: { animated: true },
            proOptions: { hideAttribution: true },
            onInit: setFlowInstance,
          },
          React.createElement("svg", { width: 0, height: 0 },
            React.createElement("defs", null,
              React.createElement(
                "linearGradient",
                { id: "edge-gradient", x1: "0%", y1: "0%", x2: "100%", y2: "0%" },
                React.createElement("stop", { offset: "0%", stopColor: "#ff5a5f" }),
                React.createElement("stop", { offset: "100%", stopColor: "#ff7a45" })
              )
            )
          ),
          React.createElement(Background, { gap: 24, size: 1.2 }),
          React.createElement(MiniMap, {
            pannable: true,
            zoomable: true,
            nodeColor: () => "#ff5a5f",
            maskColor: "rgba(0, 0, 0, 0.45)",
          }),
          React.createElement(Controls, { showInteractive: false }),
          React.createElement(
            Panel,
            { position: "bottom-right" },
            React.createElement(
              "div",
              {
                style: {
                  padding: "12px 14px",
                  border: "1px solid rgba(255,255,255,0.08)",
                  borderRadius: "16px",
                  background: "rgba(10, 12, 18, 0.82)",
                  color: "#9fa9c4",
                  fontSize: "12px",
                  letterSpacing: "0.02em",
                },
              },
              "Drag nodes, zoom canvas, inspect flow"
            )
          )
        )
      )
    );
  }

  const root = ReactDOM.createRoot(document.getElementById("root"));
  root.render(React.createElement(App));
})();
