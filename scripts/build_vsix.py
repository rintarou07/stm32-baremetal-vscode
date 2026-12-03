"""Package stm32-baremetal-vscode into a standalone .vsix installer without npm/vsce."""

import json
import os
import xml.sax.saxutils as xml_escape
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PKG = json.load(open(os.path.join(ROOT, "package.json"), encoding="utf-8"))

VERSION = PKG["version"]
PUBLISHER = PKG["publisher"]
NAME = PKG["name"]
DISPLAY_NAME = xml_escape.escape(PKG["displayName"])
DESC = xml_escape.escape(PKG["description"])

OUT_DIR = os.path.join(ROOT, "dist")
os.makedirs(OUT_DIR, exist_ok=True)
VSIX_PATH = os.path.join(OUT_DIR, f"{NAME}-{VERSION}.vsix")

CONTENT_TYPES = """<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension=".vsixmanifest" ContentType="text/xml"/>
  <Default Extension=".json" ContentType="application/json"/>
  <Default Extension=".js" ContentType="application/javascript"/>
  <Default Extension=".md" ContentType="text/markdown"/>
  <Default Extension=".h" ContentType="text/plain"/>
  <Default Extension=".c" ContentType="text/plain"/>
  <Default Extension=".ld" ContentType="text/plain"/>
  <Default Extension=".svd" ContentType="text/xml"/>
  <Default Extension=".clangd" ContentType="text/plain"/>
</Types>
"""

MANIFEST = f"""<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="{NAME}" Version="{VERSION}" Publisher="{PUBLISHER}" />
    <DisplayName>{DISPLAY_NAME}</DisplayName>
    <Description xml:space="preserve">{DESC}</Description>
    <Categories>Other,Programming Languages</Categories>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="{PKG['engines']['vscode']}" />
    </Properties>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code" />
  </Installation>
  <Dependencies />
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true" />
  </Assets>
</PackageManifest>
"""

TOP_FILES = ["package.json", "extension.js", "LICENSE", "README.md"]


def main():
    count = 0
    with zipfile.ZipFile(VSIX_PATH, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", CONTENT_TYPES)
        z.writestr("extension.vsixmanifest", MANIFEST)

        for fn in TOP_FILES:
            full = os.path.join(ROOT, fn)
            z.write(full, f"extension/{fn}")
            count += 1

        assets_dir = os.path.join(ROOT, "assets")
        for dirpath, _, filenames in os.walk(assets_dir):
            for fn in sorted(filenames):
                full = os.path.join(dirpath, fn)
                rel = os.path.relpath(full, ROOT).replace("\\", "/")
                z.write(full, f"extension/{rel}")
                count += 1

    size_kb = os.path.getsize(VSIX_PATH) / 1024.0
    print(f"Built {VSIX_PATH} ({count} files, {size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
