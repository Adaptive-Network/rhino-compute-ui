// Turns an uploaded plugin into a Yak package file, so that uploads and Yak packages are installed in the same way.
import { unzipSync, zipSync, type Unzipped, type Zippable } from "fflate";

export const MAX_PLUGIN = 50 * 1024 * 1024;
const MAX_UNPACKED = 300 * 1024 * 1024;

/** The message is for the person who uploaded the file. */
export class PluginError extends Error {}

const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);
const isFramework = (folder: string) => /(^|\/)net\d[^/]*\/$/i.test(folder);

function unpack(content: Uint8Array): Unzipped {
  let total = 0;
  try {
    return unzipSync(content, {
      filter: ({ name, originalSize }) => {
        total += originalSize;
        if (total > MAX_UNPACKED) throw new PluginError("The files in this zip are larger than 300 MB together");
        return !/[\\/]$/.test(name) && !name.startsWith("__MACOSX/");
      },
    });
  } catch (error) {
    throw error instanceof PluginError ? error : new PluginError("This isn't a zip file that can be read");
  }
}

/** Accepts a `.gha`, a `.zip` with one or more in it, or a `.yak`. */
// @lat: [[workspaces#Workspaces#Uploaded plugins]]
export function toYak(fileName: string, content: Uint8Array, id: string) {
  // On Windows, zips can have backslashes in their paths.
  const entries: Record<string, Uint8Array> = /\.gha$/i.test(fileName)
    ? { [fileName.replace(/^.*[\\/]/, "")]: content }
    : Object.fromEntries(Object.entries(unpack(content)).map(([path, data]) => [path.replaceAll("\\", "/"), data]));
  const paths = Object.keys(entries);
  if (paths.some((path) => path.startsWith("/") || path.includes(":") || path.split("/").includes("..")))
    throw new PluginError("This zip has files with unsafe paths");

  const plugins = paths.filter((path) => /\.gha$/i.test(path));
  if (!plugins.length) throw new PluginError("There is no .gha file in it, so Grasshopper has nothing to load");

  // Zips often have everything in a folder. A package needs its .gha, or folders such as net7.0 with one, at the top.
  const depth = (folder: string) => folder.split("/").length;
  const nearest = plugins.map(folderOf).sort((a, b) => depth(a) - depth(b) || a.localeCompare(b))[0]!;
  const root = isFramework(nearest) ? folderOf(nearest.slice(0, -1)) : nearest;

  const label = fileName.replace(/\.[^.]*$/, "").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  const name = `${label || "plugin"}-${id.slice(0, 8)}`;
  const files: Zippable = {};
  for (const [path, data] of Object.entries(entries)) if (path.startsWith(root)) files[path.slice(root.length)] = data;
  files["manifest.yml"] = new TextEncoder().encode(`name: ${name}\nversion: 1.0.0\nauthors:\n- uploaded\ndescription: Uploaded to Rhino Compute UI\n`);
  // Yak only installs packages on Linux that say they are for any platform.
  return { fileName: `${name}-1.0.0-any-any.yak`, content: zipSync(files, { level: 1 }) };
}
