using System.Collections;
using System.Drawing.Imaging;
using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using Grasshopper;
using Grasshopper.Kernel;
using Grasshopper.Kernel.Types;

namespace NodePen.Library;

public sealed class LibraryInfo : GH_AssemblyInfo
{
    public override string Name => "NodePen Library";
    public override Guid Id => new("5f0c1c1e-3c55-4d7e-9a43-0d7a7f9f6d10");
    public override string Description => "Describes every loaded component as a NodePen template.";
}

/// <summary>
/// Its one output is a JSON list of NodePen templates: every component and parameter that this Grasshopper has loaded.
/// `nodepen-solve --library` puts it in a file and solves that, so no other access to Grasshopper is needed.
/// </summary>
public sealed class LibraryComponent()
    : GH_Component("NodePen Library", "Library", "Every loaded component, as NodePen templates", "NodePen", "Util")
{
    /// <summary>A component with this keyword is made for NodePen. A workspace can show only those.</summary>
    private const string Marker = "NodePen";

    public override Guid ComponentGuid => new("b7a4b7f2-3f0b-4d6b-8f4e-2c1f6f1b7c55");

    public override GH_Exposure Exposure => GH_Exposure.hidden;

    protected override void RegisterInputParams(GH_InputParamManager pManager)
    {
    }

    protected override void RegisterOutputParams(GH_OutputParamManager pManager) =>
        pManager.AddTextParameter("Library", "L", "A JSON list of NodePen templates", GH_ParamAccess.item);

    protected override void SolveInstance(IGH_DataAccess data)
    {
        var templates = new JsonArray();
        var failures = new List<string>();

        foreach (var proxy in Instances.ComponentServer.ObjectProxies)
        {
            // Obsolete and hidden ones can't be placed in Grasshopper either.
            if (proxy.Obsolete || proxy.Kind != GH_ObjectType.CompiledObject || proxy.Exposure.HasFlag(GH_Exposure.hidden))
            {
                continue;
            }

            try
            {
                if (Describe(proxy) is { } template)
                {
                    templates.Add((JsonNode)template);
                }
            }
            catch (Exception e)
            {
                // The rest of a plugin can still be fine.
                failures.Add($"{proxy.Desc.Name}: {e.Message}");
            }
        }

        // What Grasshopper itself couldn't load, such as a plugin that needs a Windows library.
        failures.AddRange(Instances.ComponentServer.LoadingExceptions.Select(failure => $"{failure.Name}: {failure.Message}"));

        foreach (var failure in failures.Take(50))
        {
            AddRuntimeMessage(GH_RuntimeMessageLevel.Warning, failure);
        }

        data.SetData(0, templates.ToJsonString());
    }

    private static JsonObject? Describe(IGH_ObjectProxy proxy)
    {
        var item = proxy.CreateInstance();

        if (item is not (IGH_Component or IGH_Param))
        {
            return null;
        }

        var library = Instances.ComponentServer.FindAssembly(proxy.LibraryGuid);
        var keywords = item.Keywords?.Where(keyword => !string.IsNullOrWhiteSpace(keyword)).ToList() ?? [];
        var parameters = (item as IGH_Component)?.Params;

        return new JsonObject
        {
            ["guid"] = proxy.Guid.ToString(),
            ["name"] = proxy.Desc.Name,
            ["nickName"] = proxy.Desc.NickName,
            ["description"] = proxy.Desc.Description,
            ["keywords"] = new JsonArray([.. keywords.Select(keyword => (JsonNode?)keyword)]),
            ["libraryName"] = library?.Name ?? "",
            ["category"] = proxy.Desc.Category ?? "",
            ["subcategory"] = proxy.Desc.SubCategory ?? "",
            ["isObsolete"] = false,
            ["isHidden"] = false,
            ["isPlugin"] = library is { IsCoreLibrary: false },
            ["isMarked"] = keywords.Contains(Marker, StringComparer.OrdinalIgnoreCase),
            ["icon"] = IconOf(proxy),
            // NodePen draws parameters, sliders and panels itself, and expects no ports for them.
            ["inputs"] = Ports(parameters?.Input, "input"),
            ["outputs"] = Ports(parameters?.Output, "output"),
            ["toggles"] = new JsonArray(),
        };
    }

    private static JsonArray Ports(IEnumerable<IGH_Param>? parameters, string direction) =>
        new([.. (parameters ?? []).Select((parameter, order) => (JsonNode?)Port(parameter, order, direction))]);

    private static JsonObject Port(IGH_Param parameter, int order, string direction)
    {
        var port = new JsonObject
        {
            ["__order"] = order,
            ["__direction"] = direction,
            ["name"] = parameter.Name,
            ["nickName"] = parameter.NickName,
            ["description"] = parameter.Description,
            ["typeName"] = TypeName(parameter),
            ["keywords"] = new JsonArray(),
            ["isOptional"] = parameter.Optional,
            ["access"] = parameter.Access.ToString(),
        };

        if (direction == "input" && DefaultValue(parameter) is { } value)
        {
            port["defaultValue"] = value;
        }

        return port;
    }

    /// <summary>NodePen's names are Grasshopper's own, with a few exceptions.</summary>
    private static string TypeName(IGH_Param parameter) => parameter.TypeName.ToLowerInvariant() switch
    {
        "generic data" => "generic",
        "colour" => "color",
        "text" => "string",
        "" => "generic",
        var name => name,
    };

    /// <summary>The value that an input has without a wire. Only a single value, because that is what a template holds.</summary>
    private static string? DefaultValue(IGH_Param parameter)
    {
        // `PersistentData` is on the generic GH_PersistentParam<T>, which has no base type without T.
        var data = parameter.GetType().GetProperty("PersistentData")?.GetValue(parameter);
        var items = data is null ? null : (data.GetType().GetMethod("AllData", [typeof(bool)])?.Invoke(data, [true]) as IEnumerable)?.Cast<IGH_Goo>().ToList();

        return items is not [var item] ? null : item switch
        {
            GH_Number number => number.Value.ToString("R", CultureInfo.InvariantCulture),
            GH_Integer integer => integer.Value.ToString(CultureInfo.InvariantCulture),
            GH_Boolean boolean => boolean.Value ? "true" : "false",
            GH_String text => text.Value,
            GH_Point point => Join(point.Value.X, point.Value.Y, point.Value.Z),
            GH_Vector vector => Join(vector.Value.X, vector.Value.Y, vector.Value.Z),
            GH_Interval domain => Join(domain.Value.T0, domain.Value.T1),
            _ => null,
        };
    }

    private static string Join(params double[] numbers) =>
        string.Join(",", numbers.Select(number => number.ToString("R", CultureInfo.InvariantCulture)));

    private static string? IconOf(IGH_ObjectProxy proxy)
    {
        try
        {
            return Draw(proxy);
        }
        catch (Exception)
        {
            // Drawing depends on the platform, and NodePen can do without an icon.
            return null;
        }
    }

    // On its own, because a missing drawing library already fails when .NET compiles the method that uses it.
    [MethodImpl(MethodImplOptions.NoInlining)]
    private static string? Draw(IGH_ObjectProxy proxy)
    {
        using var stream = new MemoryStream();
        proxy.Icon?.Save(stream, ImageFormat.Png);
        return stream.Length > 0 ? Convert.ToBase64String(stream.ToArray()) : null;
    }
}
