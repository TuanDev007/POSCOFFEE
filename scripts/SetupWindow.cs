using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace PosCoffee.Setup
{
    internal sealed class SetupWindow : Form
    {
        private const string AppUrl = "http://localhost:18783/";
        private static readonly Color Coffee = Color.FromArgb(77, 46, 33);
        private static readonly Color Background = Color.FromArgb(247, 242, 234);
        private static readonly Color Ink = Color.FromArgb(46, 34, 28);
        private static readonly Color Muted = Color.FromArgb(103, 80, 66);
        private static readonly Color Surface = Color.FromArgb(255, 253, 249);
        private static readonly Color Error = Color.FromArgb(147, 49, 40);

        private readonly Button start;
        private readonly Button stop;
        private readonly Button backup;
        private readonly Label status;
        private readonly ProgressBar progress;
        private readonly RichTextBox log;
        private bool busy;

        private static readonly string ProjectRoot = Path.GetFullPath(
            Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", ".."));
        private static readonly string SetupScript = Path.Combine(ProjectRoot, "scripts", "setup.ps1");

        [STAThread]
        private static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            if (Array.Exists(args, a => String.Equals(a, "/verify", StringComparison.OrdinalIgnoreCase)))
            {
                using (var window = new SetupWindow(false))
                {
                    window.CreateControl();
                    return window.Controls.Count == 1 && window.AcceptButton == window.start
                        && File.Exists(SetupScript) && File.Exists(Path.Combine(ProjectRoot, "setup.bat")) ? 0 : 1;
                }
            }
            Application.Run(new SetupWindow(Array.Exists(args, a =>
                String.Equals(a, "/start", StringComparison.OrdinalIgnoreCase))));
            return 0;
        }

        private SetupWindow(bool startOnOpen)
        {
            Text = "POSCOFFEE · Quản lý dự án";
            StartPosition = FormStartPosition.CenterScreen;
            Font = new Font("Segoe UI", 10);
            AutoScaleMode = AutoScaleMode.Font;
            BackColor = Background;
            ForeColor = Ink;
            ClientSize = new Size(730, 540);
            MinimumSize = new Size(625, 475);

            var layout = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                Padding = new Padding(24, 18, 24, 18),
                ColumnCount = 1,
                RowCount = 5
            };
            layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            Controls.Add(layout);

            var title = new Label
            {
                AutoSize = true,
                Text = "POSCOFFEE",
                Font = new Font(Font.FontFamily, 24, FontStyle.Bold),
                ForeColor = Coffee,
                Margin = new Padding(0)
            };
            layout.Controls.Add(title, 0, 0);

            status = new Label
            {
                AutoSize = true,
                Text = "Chọn thao tác để bắt đầu.",
                ForeColor = Muted,
                Margin = new Padding(0, 3, 0, 14),
                AccessibleName = "Trạng thái"
            };
            layout.Controls.Add(status, 0, 1);

            var actions = new FlowLayoutPanel
            {
                AutoSize = true,
                Dock = DockStyle.Fill,
                WrapContents = false,
                Margin = new Padding(0, 0, 0, 12)
            };
            start = MakeButton("Khởi động và mở", true);
            stop = MakeButton("Dừng dự án", false);
            backup = MakeButton("Sao lưu", false);
            actions.Controls.AddRange(new Control[] { start, stop, backup });
            layout.Controls.Add(actions, 0, 2);
            AcceptButton = start;
            start.Click += async (sender, e) => await RunActionAsync("Start", "Đang khởi động");
            stop.Click += async (sender, e) => await RunActionAsync("Stop", "Đang dừng");
            backup.Click += async (sender, e) => await RunActionAsync("Backup", "Đang sao lưu");

            log = new RichTextBox
            {
                Dock = DockStyle.Fill,
                ReadOnly = true,
                BackColor = Surface,
                ForeColor = Ink,
                BorderStyle = BorderStyle.FixedSingle,
                Margin = new Padding(0),
                ScrollBars = RichTextBoxScrollBars.Vertical,
                DetectUrls = false,
                AccessibleName = "Nhật ký tiến trình"
            };
            layout.Controls.Add(log, 0, 3);
            progress = new ProgressBar
            {
                Dock = DockStyle.Fill,
                Height = 8,
                Style = ProgressBarStyle.Continuous,
                Margin = new Padding(0, 12, 0, 0),
                AccessibleName = "Tiến trình"
            };
            layout.Controls.Add(progress, 0, 4);

            FormClosing += (sender, e) =>
            {
                if (busy && e.CloseReason == CloseReason.UserClosing)
                    e.Cancel = true;
            };
            if (startOnOpen)
                Shown += async (sender, e) => await RunActionAsync("Start", "Đang khởi động");
        }

        private Button MakeButton(string title, bool primary)
        {
            var button = new Button
            {
                AutoSize = true,
                MinimumSize = new Size(112, 39),
                Text = title,
                Font = new Font(Font, FontStyle.Bold),
                FlatStyle = FlatStyle.Flat,
                BackColor = primary ? Coffee : Surface,
                ForeColor = primary ? Color.White : Ink,
                Margin = new Padding(0, 0, 8, 0),
                Padding = new Padding(11, 0, 11, 0),
                UseVisualStyleBackColor = false
            };
            button.FlatAppearance.BorderColor = primary ? Coffee : Color.FromArgb(209, 192, 176);
            return button;
        }

        private async Task RunActionAsync(string action, string heading)
        {
            if (busy) return;

            busy = true;
            start.Enabled = stop.Enabled = backup.Enabled = false;
            progress.Style = ProgressBarStyle.Marquee;
            status.ForeColor = Muted;
            status.Text = heading + "…";
            AppendLog(DateTime.Now.ToString("HH:mm:ss") + " · " + heading, false);
            try
            {
                if (!File.Exists(SetupScript))
                    throw new FileNotFoundException("Không tìm thấy scripts\\setup.ps1. Hãy mở setup.bat trong thư mục dự án.", SetupScript);

                int exitCode = await Task.Run(() => RunScript(ProjectRoot, SetupScript, action));
                if (exitCode == 3010)
                {
                    status.Text = "Cần khởi động lại Windows rồi đăng nhập để tiếp tục.";
                    AppendLog(status.Text, false);
                }
                else if (exitCode != 0)
                {
                    status.ForeColor = Error;
                    status.Text = "Thao tác chưa hoàn tất. Xem chi tiết trong nhật ký.";
                    AppendLog("Mã thoát " + exitCode, true);
                }
                else
                {
                    status.Text = action == "Start" ? "Dự án đang chạy."
                        : action == "Stop" ? "Đã dừng dự án."
                        : "Đã tạo bản sao lưu.";
                    AppendLog(status.Text, false);
                    if (action == "Start") OpenBrowser();
                }
            }
            catch (Exception ex)
            {
                status.ForeColor = Error;
                status.Text = "Thao tác chưa hoàn tất. Xem chi tiết trong nhật ký.";
                AppendLog(ex.Message, true);
            }
            finally
            {
                progress.Style = ProgressBarStyle.Continuous;
                progress.Value = 0;
                start.Enabled = stop.Enabled = backup.Enabled = true;
                busy = false;
            }
        }

        private void OpenBrowser()
        {
            try
            {
                Process.Start(new ProcessStartInfo(AppUrl) { UseShellExecute = true });
            }
            catch (Exception ex)
            {
                status.Text = "Dự án đang chạy tại " + AppUrl;
                AppendLog("Windows chưa mở được trình duyệt. " + ex.Message, true);
            }
        }

        private int RunScript(string root, string script, string action)
        {
            string powershell = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System),
                "WindowsPowerShell", "v1.0", "powershell.exe");
            using (var process = new Process())
            {
                process.StartInfo = new ProcessStartInfo
                {
                    FileName = powershell,
                    Arguments = "-NoProfile -ExecutionPolicy Bypass -File \"" + script + "\" -Action " + action,
                    WorkingDirectory = root,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    StandardOutputEncoding = Encoding.UTF8,
                    StandardErrorEncoding = Encoding.UTF8
                };
                process.OutputDataReceived += (sender, e) => QueueLog(e.Data, false);
                process.ErrorDataReceived += (sender, e) => QueueLog(e.Data, true);
                process.Start();
                process.BeginOutputReadLine();
                process.BeginErrorReadLine();
                process.WaitForExit();
                return process.ExitCode;
            }
        }

        private void QueueLog(string line, bool isError)
        {
            if (line != null && !IsDisposed)
                BeginInvoke(new Action(() => AppendLog(line, isError)));
        }

        private void AppendLog(string line, bool isError)
        {
            log.SelectionStart = log.TextLength;
            log.SelectionColor = isError ? Error : Ink;
            log.AppendText(line + Environment.NewLine);
            log.ScrollToCaret();
        }
    }
}
