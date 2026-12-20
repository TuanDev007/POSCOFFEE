using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;

internal static class PackageInstaller
{
    private const string Payload = "PosCoffee.Payload.zip";
    private const string Caption = "Cài đặt POSCOFFEE";

    [STAThread]
    private static int Main(string[] args)
    {
        bool verify = args.Length == 1 && args[0] == "/verify";
        bool extractOnly = args.Length == 2 && args[0] == "/extract-only";
        if (args.Length != 0 && !verify && !extractOnly) return 2;

        try
        {
            if (verify)
            {
                ProcessPayload(null);
                return 0;
            }
            if (extractOnly)
            {
                Extract(args[1]);
                return 0;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var dialog = new FolderBrowserDialog())
            {
                dialog.Description = "Chọn thư mục để tạo thư mục con POSCOFFEE.";
                dialog.SelectedPath = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
                if (dialog.ShowDialog() != DialogResult.OK) return 0;
                var target = Path.Combine(dialog.SelectedPath, "POSCOFFEE");
                Extract(target);
                Process.Start(new ProcessStartInfo
                {
                    FileName = Path.Combine(target, "setup.bat"),
                    WorkingDirectory = target,
                    UseShellExecute = true
                });
                return 0;
            }
        }
        catch (Exception error)
        {
            if (!verify && !extractOnly)
                MessageBox.Show(error.Message, Caption, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    private static void Extract(string destination)
    {
        var target = Path.GetFullPath(destination);
        if (Directory.Exists(target) || File.Exists(target))
            throw new IOException("Đã có dữ liệu ở " + target + ". Hãy chọn vị trí khác.");

        // Prepare the complete tree beside the target and publish it with a move that refuses overwrite.
        var staging = Path.Combine(Path.GetDirectoryName(target), ".poscoffee-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(staging);
        try
        {
            ProcessPayload(staging);
            Directory.Move(staging, target);
        }
        catch (Exception error)
        {
            throw new IOException("Không thể giải nén vào " + target + ". Các file giải nén dở nằm ở " + staging + ".", error);
        }
    }

    private static void ProcessPayload(string staging)
    {
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(Payload))
        {
            if (stream == null) throw new InvalidDataException("Bộ cài thiếu gói mã nguồn.");
            using (var zip = new ZipArchive(stream, ZipArchiveMode.Read))
            {
                foreach (var entry in zip.Entries)
                {
                    ValidatePath(entry.FullName);
                    if (!names.Add(entry.FullName))
                        throw new InvalidDataException("Gói cài đặt chứa đường dẫn trùng.");
                    using (var input = entry.Open())
                    {
                        if (staging == null)
                        {
                            input.CopyTo(Stream.Null);
                            continue;
                        }
                        var output = Path.Combine(staging, entry.FullName.Replace('/', Path.DirectorySeparatorChar));
                        Directory.CreateDirectory(Path.GetDirectoryName(output));
                        using (var file = new FileStream(output, FileMode.CreateNew, FileAccess.Write))
                            input.CopyTo(file);
                    }
                }
            }
        }
        foreach (var required in new[] {
            ".local-pos/runtime/POSCOFFEE-Setup.exe",
            "setup.bat", "scripts/setup.ps1", "scripts/setup-runtime.ps1", "backend/server.js", "backend/package-lock.json",
            "backend/prisma/schema.prisma", "frontend/index.html", "frontend/package-lock.json", "frontend/src/main.jsx"
        })
            if (!names.Contains(required)) throw new InvalidDataException("Bộ cài thiếu " + required + ".");
    }

    private static void ValidatePath(string name)
    {
        if (name.IndexOf('\\') >= 0 || name.IndexOf(':') >= 0)
            throw new InvalidDataException("Gói cài đặt chứa đường dẫn không hợp lệ.");
        foreach (var part in name.Split('/'))
        {
            if (part.Length == 0 || part == "." || part == ".." || part.EndsWith(".") || part.EndsWith(" ") ||
                part.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
                throw new InvalidDataException("Gói cài đặt chứa đường dẫn không hợp lệ.");
        }
    }
}
