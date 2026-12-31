using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using NodePen.Grasshopper;

// Converts one NodePen document to a Grasshopper file and solves it on the Rhino.Compute next to it.
//   nodepen-solve <folder>
// Reads document.json and templates.json from the folder, and writes definition.ghx and out.json to it.
//   nodepen-solve --library <folder>
// Solves the NodePen Library component (vm/nodepen-library) instead, and writes what it found to library.json.
// Environment: COMPUTE_URL (default http://localhost:5000) and RHINO_COMPUTE_KEY.
// Exit code: 0 when out.json has results, 1 when it has an error.

var isLibrary = args is ["--library", _];

if (!isLibrary && args is not [_])
{
    Console.Error.WriteLine("usage: nodepen-solve [--library] <folder>");
    return 2;
}

var folder = args[^1];

var output = new JsonObject();
var succeeded = false;

try
{
    await (isLibrary ? ReadLibrary() : Solve());
    succeeded = true;
}
catch (Exception e) when (e is NotSupportedException or JsonException or HttpRequestException or SolveException or TaskCanceledException)
{
    Console.Error.WriteLine(e.Message);
    output["error"] = e.Message;
}

await File.WriteAllTextAsync(Path.Combine(folder, "out.json"), output.ToJsonString());
return succeeded ? 0 : 1;

async Task Solve()
{
    var converter = new GrasshopperConverter(NodeTemplate.ParseList(await Read("templates.json")));
    var document = NodePenDocument.Parse(await Read("document.json"));

    // Every output, because the editor shows results on the canvas and not only in the script controls.
    var file = converter.Convert(document, OutputSelection.All);
    await File.WriteAllTextAsync(Path.Combine(folder, "definition.ghx"), file.Ghx);

    output["warnings"] = ToArray(file.Warnings.Select(warning => JsonValue.Create(warning)));
    output["outputs"] = ToArray(file.Outputs.Select(ToJson));

    foreach (var warning in file.Warnings)
    {
        Console.WriteLine($"warning: {warning}");
    }

    if (file.Outputs.Count == 0)
    {
        throw new SolveException("There is nothing to run: no node in this definition has an output that could be converted.");
    }

    Console.WriteLine($"converted {document.Nodes.Count} nodes, {file.Outputs.Count} outputs");

    using var compute = Connect();
    var watch = Stopwatch.StartNew();
    var response = await Post(compute, "/grasshopper", file.ToComputeRequest());
    output["solveMs"] = watch.ElapsedMilliseconds;
    Console.WriteLine($"solved in {watch.ElapsedMilliseconds} ms");

    var values = response["values"]?.AsArray() ?? throw new SolveException("Rhino.Compute's answer has no values.");
    output["values"] = values.DeepClone();
    output["computeErrors"] = response["errors"]?.DeepClone() ?? new JsonArray();
    output["computeWarnings"] = response["warnings"]?.DeepClone() ?? new JsonArray();

    watch.Restart();
    output["meshes"] = await CreateMeshes(compute, values);
    output["meshMs"] = watch.ElapsedMilliseconds;
}

// Grasshopper knows its components only while it runs, so a component of our own lists them from inside.
async Task ReadLibrary()
{
    const string Component = "b7a4b7f2-3f0b-4d6b-8f4e-2c1f6f1b7c55";
    var template = new NodeTemplate
    {
        Guid = Component, Name = "NodePen Library", NickName = "Library", Category = "NodePen",
        Outputs = [new PortTemplate { Name = "Library", NickName = "L", TypeName = "text" }],
    };
    var document = NodePenDocument.Parse($$"""
        { "id": "library", "version": 1, "meta": { "name": "Library" }, "groups": {}, "clusters": {}, "settings": {},
          "controls": { "input": {}, "output": {} },
          "nodes": { "library": {
            "instanceId": "0c8bd9a5-7a51-4b0e-a1a8-6d6a3f1f7f01", "templateId": "{{Component}}",
            "position": { "x": 0, "y": 0 }, "dimensions": { "width": 100, "height": 40 },
            "status": { "isVisible": true, "isEnabled": true, "isProvisional": false },
            "values": {}, "sources": {}, "inputs": {}, "outputs": { "0c8bd9a5-7a51-4b0e-a1a8-6d6a3f1f7f02": 0 },
            "portConfigurations": {}, "nodeConfiguration": {} } } }
        """);
    var file = new GrasshopperConverter([template]).Convert(document, OutputSelection.All);

    using var compute = Connect();
    var watch = Stopwatch.StartNew();
    var response = await Post(compute, "/grasshopper", file.ToComputeRequest());
    output["solveMs"] = watch.ElapsedMilliseconds;
    output["computeErrors"] = response["errors"]?.DeepClone() ?? new JsonArray();
    output["computeWarnings"] = response["warnings"]?.DeepClone() ?? new JsonArray();

    var data = response["values"]?.AsArray().SelectMany(value => value!["InnerTree"]!.AsObject()).SelectMany(branch => branch.Value!.AsArray())
        .FirstOrDefault()?["data"]?.GetValue<string>();
    // Compute writes a text as JSON, so the list is JSON inside JSON.
    var text = data is null ? null : TryParse(data) is JsonValue inner ? inner.GetValue<string>() : data;

    if (text is null || TryParse(text) is not JsonArray { Count: > 0 } templates)
    {
        throw new SolveException("Grasshopper gave no list of components. The NodePen Library plugin probably didn't load.");
    }

    await File.WriteAllTextAsync(Path.Combine(folder, "library.json"), text);
    Console.WriteLine($"found {templates.Count} components");
}

HttpClient Connect()
{
    var compute = new HttpClient
    {
        BaseAddress = new Uri(Environment.GetEnvironmentVariable("COMPUTE_URL") ?? "http://localhost:5000"),
        // The sandbox's own lifetime is the limit.
        Timeout = Timeout.InfiniteTimeSpan,
    };
    compute.DefaultRequestHeaders.Add("RhinoComputeKey", Environment.GetEnvironmentVariable("RHINO_COMPUTE_KEY") ?? "");
    return compute;
}

// Only Rhino can turn a brep or a SubD into something to draw, so ask for meshes while it is still running.
async Task<JsonArray> CreateMeshes(HttpClient compute, JsonArray values)
{
    var meshes = new JsonArray();

    foreach (var (type, endpoint, extra) in new (string, string, JsonNode?)[]
    {
        ("Rhino.Geometry.Brep", "/rhino/geometry/mesh/createfrombrep-brep", null),
        ("Rhino.Geometry.SubD", "/rhino/geometry/mesh/createfromsubd-subd_int", JsonValue.Create(4)),
    })
    {
        var items = (
            from value in values
            from branch in value!["InnerTree"]!.AsObject()
            from item in branch.Value!.AsArray().Index()
            where item.Item?["type"]?.GetValue<string>() == type
            select (Param: value["ParamName"]!.GetValue<string>(), Path: branch.Key, item.Index, Data: item.Item!["data"]!.GetValue<string>())).ToList();

        if (items.Count == 0)
        {
            continue;
        }

        try
        {
            // `multiple` takes a list of argument lists, so one request does them all.
            var arguments = ToArray(items.Select(item =>
                extra is null ? new JsonArray(JsonNode.Parse(item.Data)) : new JsonArray(JsonNode.Parse(item.Data), extra.DeepClone())));
            var results = (await Post(compute, $"{endpoint}?multiple=true", arguments.ToJsonString())).AsArray();

            foreach (var (item, result) in items.Zip(results))
            {
                meshes.Add(new JsonObject
                {
                    ["param"] = item.Param,
                    ["path"] = item.Path,
                    ["index"] = item.Index,
                    // One mesh for a SubD, and one per face for a brep.
                    ["meshes"] = result is JsonArray ? result.DeepClone() : new JsonArray(result?.DeepClone()),
                });
            }

            Console.WriteLine($"meshed {items.Count} of {type}");
        }
        catch (Exception e) when (e is SolveException or JsonException or HttpRequestException)
        {
            // The results are still good without a preview.
            Console.WriteLine($"warning: no 3D preview for {type}: {e.Message}");
        }
    }

    return meshes;
}

async Task<JsonNode> Post(HttpClient compute, string path, string json)
{
    using var body = new StringContent(json, Encoding.UTF8, "application/json");
    using var response = await compute.PostAsync(path, body);
    var text = await response.Content.ReadAsStringAsync();

    // Compute answers 500 when a component has an error, but the body can still have the results of the others.
    var parsed = TryParse(text);

    if (!response.IsSuccessStatusCode && parsed?["values"] is null)
    {
        throw new SolveException($"Rhino.Compute returned HTTP {(int)response.StatusCode} for {path}: {text[..Math.Min(text.Length, 1000)]}");
    }

    return parsed ?? throw new SolveException($"Rhino.Compute's answer to {path} isn't JSON.");
}

static JsonNode? TryParse(string text)
{
    try
    {
        return JsonNode.Parse(text);
    }
    catch (JsonException)
    {
        return null;
    }
}

Task<string> Read(string name) => File.ReadAllTextAsync(Path.Combine(folder, name));

static JsonArray ToArray(IEnumerable<JsonNode?> nodes) => new([.. nodes]);

static JsonObject ToJson(ComputeParameter parameter) => new()
{
    ["name"] = parameter.Name,
    ["nodeInstanceId"] = parameter.NodeInstanceId,
    ["portInstanceId"] = parameter.PortInstanceId,
};

internal sealed class SolveException(string message) : Exception(message);
