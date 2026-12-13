using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("KAGURA VJ Native v3.4.1 Setup")]
[assembly: AssemblyDescription("KAGURA VJ Native v3.4.1 Windows Installer (100% Pure Rust DX12/Vulkan · Built-in FFmpeg 4K Export) — Created by Trần Bình")]
[assembly: AssemblyCompany("Trần Bình")]
[assembly: AssemblyProduct("KAGURA VJ Native v3.4.1")]
[assembly: AssemblyCopyright("© 2026 Trần Bình. All rights reserved.")]
[assembly: AssemblyVersion("3.4.1.0")]
[assembly: AssemblyFileVersion("3.4.1.0")]

namespace KaguraNativeSetup
{
    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072; // TLS 1.2
            bool silent = false;
            string customDir = null;
            bool skipAi = false;
            bool noShortcuts = false;

            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i];
                if (a.Equals("--silent", StringComparison.OrdinalIgnoreCase) || a.Equals("/S", StringComparison.OrdinalIgnoreCase))
                    silent = true;
                else if (a.StartsWith("--dir=", StringComparison.OrdinalIgnoreCase))
                    customDir = a.Substring(6).Trim('"');
                else if (a.Equals("--skip-ai", StringComparison.OrdinalIgnoreCase))
                    skipAi = true;
                else if (a.Equals("--no-shortcuts", StringComparison.OrdinalIgnoreCase))
                    noShortcuts = true;
            }

            if (silent)
            {
                string rawDir = string.IsNullOrWhiteSpace(customDir)
                    ? InstallerCore.DefaultInstallDir
                    : customDir;
                string dir = InstallerCore.NormalizeInstallDir(rawDir);
                try
                {
                    InstallerCore.RunInstall(
                        dir,
                        !noShortcuts,
                        !noShortcuts,
                        InstallerCore.IsFullLocalAiEdition && !skipAi,
                        "qwen2.5:3b",
                        (pct, msg) => Console.WriteLine("[" + pct + "%] " + msg)
                    );
                    return 0;
                }
                catch (Exception ex)
                {
                    Console.Error.WriteLine("INSTALL_ERROR: " + ex.Message);
                    return 1;
                }
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new WizardForm());
            return 0;
        }
    }

    static class InstallerCore
    {
#if FULL_LOCAL_AI
        public const bool IsFullLocalAiEdition = true;
        public const string EditionShort = "100% Pure Rust GPU · Full Local AI + Neural AI";
#else
        public const bool IsFullLocalAiEdition = false;
        public const string EditionShort = "100% Pure Rust GPU · Embedded Neural AI (0% WebView2)";
#endif

        public const string AppFolderName = "KAGURA-VJ-Native";

        public static string DefaultInstallDir
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), AppFolderName); }
        }

        public static string NormalizeInstallDir(string rawPath)
        {
            if (string.IsNullOrWhiteSpace(rawPath))
                return DefaultInstallDir;

            string cleaned = rawPath.Trim().Trim('"');
            if (string.IsNullOrWhiteSpace(cleaned))
                return DefaultInstallDir;

            string full = Path.GetFullPath(cleaned);
            string root = Path.GetPathRoot(full);
            string trimmed = full.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);

            if (string.Equals(full, root, StringComparison.OrdinalIgnoreCase) || trimmed.EndsWith(":"))
            {
                return Path.Combine(root, AppFolderName);
            }

            string leaf = Path.GetFileName(trimmed);
            if (leaf.Equals("KAGURA-VJ-Native", StringComparison.OrdinalIgnoreCase) ||
                leaf.Equals("KAGURA VJ Native", StringComparison.OrdinalIgnoreCase))
            {
                return trimmed;
            }

            return Path.Combine(trimmed, AppFolderName);
        }

        public static void RunInstall(
            string installDir,
            bool createDesktopShortcut,
            bool createStartMenuShortcut,
            bool installLocalAi,
            string ollamaModel,
            Action<int, string> report)
        {
            installDir = NormalizeInstallDir(installDir);

            report(8, "Đang kiểm tra tiến trình KAGURA VJ Native đang chạy...");
            foreach (var proc in Process.GetProcessesByName("kagura-vj-native"))
            {
                try { proc.Kill(); proc.WaitForExit(3000); } catch { }
            }

            report(25, "100% Native DirectX 12 / Vulkan GPU · Tích hợp sẵn FFmpeg xuất video 1080p/2K/4K!");
            report(35, "Đang giải nén KAGURA VJ Native v3.4.1 + FFmpeg vào: " + installDir);
            Directory.CreateDirectory(installDir);

            var installedFiles = new System.Collections.Generic.List<string>();
            long totalBytes = 0;

            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("KaguraNativePayload.zip"))
            {
                if (stream == null)
                    throw new InvalidOperationException("Không tìm thấy gói dữ liệu nhúng KaguraNativePayload.zip.");
                using (var archive = new ZipArchive(stream, ZipArchiveMode.Read))
                {
                    foreach (var entry in archive.Entries)
                    {
                        if (string.IsNullOrEmpty(entry.Name)) continue;
                        string destName = entry.FullName.Replace('/', Path.DirectorySeparatorChar);
                        if (destName.Equals("kagura-settings.default.json", StringComparison.OrdinalIgnoreCase))
                        {
                            string cfgTarget = Path.Combine(installDir, "kagura-settings.json");
                            if (!File.Exists(cfgTarget))
                            {
                                entry.ExtractToFile(cfgTarget, false);
                            }
                            continue;
                        }
                        string fullDest = Path.Combine(installDir, destName);
                        string parent = Path.GetDirectoryName(fullDest);
                        if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);
                        entry.ExtractToFile(fullDest, true);
                        installedFiles.Add(destName);
                        try { totalBytes += new FileInfo(fullDest).Length; } catch { }
                    }
                }
            }

            try
            {
                string manifestPath = Path.Combine(installDir, "kagura-install-manifest.txt");
                File.WriteAllLines(manifestPath, installedFiles.ToArray(), new UTF8Encoding(false));
            }
            catch { }

            report(68, "Đang tạo lối tắt Desktop / Start Menu & đăng ký ứng dụng...");
            string exePath = Path.Combine(installDir, "kagura-vj-native.exe");
            string uninstallExe = Path.Combine(installDir, "Uninstall-KAGURA-VJ-Native.exe");

            if (createDesktopShortcut)
            {
                string desk = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                CreateShortcut(Path.Combine(desk, "KAGURA VJ Native.lnk"), exePath, installDir, "", "KAGURA VJ Native v3.4.1 — Được tạo bởi Trần Bình");
            }
            if (createStartMenuShortcut)
            {
                string startDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "KAGURA VJ Native");
                Directory.CreateDirectory(startDir);
                CreateShortcut(Path.Combine(startDir, "KAGURA VJ Native.lnk"), exePath, installDir, "", "KAGURA VJ Native v3.4.1 — Được tạo bởi Trần Bình");
                if (File.Exists(uninstallExe))
                {
                    CreateShortcut(
                        Path.Combine(startDir, "Gỡ cài đặt KAGURA VJ Native.lnk"),
                        uninstallExe,
                        installDir,
                        "",
                        "Gỡ cài đặt KAGURA VJ Native v3.4.1"
                    );
                }
            }

            int estSizeKb = (int)Math.Max(1024, totalBytes / 1024);
            RegisterUninstaller(installDir, exePath, uninstallExe, estSizeKb);

            if (installLocalAi && !string.IsNullOrWhiteSpace(ollamaModel))
            {
                report(78, "Đang cấu hình Local AI Ollama (" + ollamaModel + ")...");
                InstallOllamaAndModel(ollamaModel, report);
            }
            else
            {
                report(94, "Embedded Neural AI nhúng sẵn trong .exe đã sẵn sàng 100% offline.");
            }

            report(100, "Cài đặt KAGURA VJ Native v3.4.1 hoàn tất (sẵn sàng xuất video 4K)!");
        }

        private static string FindOllamaExe()
        {
            string[] cands = new[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\Ollama\ollama.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Ollama\ollama.exe")
            };
            foreach (var c in cands)
                if (File.Exists(c)) return c;
            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
            foreach (var dir in pathEnv.Split(';'))
            {
                try
                {
                    string f = Path.Combine(dir.Trim(), "ollama.exe");
                    if (File.Exists(f)) return f;
                }
                catch { }
            }
            return null;
        }

        private static void InstallOllamaAndModel(string model, Action<int, string> report)
        {
            string ollama = FindOllamaExe();
            if (ollama == null)
            {
                report(80, "Đang tải Ollama cho Windows từ ollama.com...");
                try
                {
                    string setup = Path.Combine(Path.GetTempPath(), "OllamaSetup.exe");
                    using (var wc = new WebClient())
                        wc.DownloadFile("https://ollama.com/download/OllamaSetup.exe", setup);
                    report(85, "Đang cài đặt Ollama (chế độ im lặng)...");
                    var p = Process.Start(new ProcessStartInfo(setup, "/VERYSILENT /NORESTART") { UseShellExecute = false, CreateNoWindow = true });
                    if (p != null) p.WaitForExit();
                    try { File.Delete(setup); } catch { }
                    Thread.Sleep(2000);
                    ollama = FindOllamaExe();
                }
                catch (Exception ex)
                {
                    report(88, "Không tải được Ollama tự động (" + ex.Message + "). Tự dùng Embedded Neural AI.");
                    return;
                }
            }
            if (ollama == null) return;

            if (!PingOllama())
            {
                try
                {
                    Process.Start(new ProcessStartInfo(ollama, "serve") { UseShellExecute = false, CreateNoWindow = true });
                    for (int i = 0; i < 10 && !PingOllama(); i++) Thread.Sleep(1000);
                }
                catch { }
            }

            report(92, "Đang tải model Local AI: " + model + "...");
            try
            {
                var pull = Process.Start(new ProcessStartInfo(ollama, "pull " + model) { UseShellExecute = false, CreateNoWindow = true });
                if (pull != null) pull.WaitForExit();
            }
            catch { }
        }

        private static bool PingOllama()
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:11434/api/tags");
                req.Timeout = 1500;
                using (var resp = req.GetResponse()) return true;
            }
            catch { return false; }
        }

        private static void CreateShortcut(string lnkPath, string targetPath, string workDir, string args, string desc)
        {
            try
            {
                Type t = Type.GetTypeFromProgID("WScript.Shell");
                dynamic shell = Activator.CreateInstance(t);
                dynamic sc = shell.CreateShortcut(lnkPath);
                sc.TargetPath = targetPath;
                sc.WorkingDirectory = workDir;
                if (!string.IsNullOrEmpty(args)) sc.Arguments = args;
                sc.Description = desc;
                sc.Save();
            }
            catch { }
        }

        private static void RegisterUninstaller(string installDir, string exePath, string uninstallExe, int estimatedSizeKb)
        {
            try
            {
                using (var key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\KaguraVJNative"))
                {
                    if (key == null) return;
                    key.SetValue("DisplayName", "KAGURA VJ Native v3.4.1 (" + EditionShort + ")");
                    key.SetValue("DisplayVersion", "3.4.1");
                    key.SetValue("Publisher", "Trần Bình");
                    key.SetValue("InstallLocation", installDir);
                    key.SetValue("InstallDate", DateTime.Now.ToString("yyyyMMdd"));
                    key.SetValue("DisplayIcon", exePath);
                    key.SetValue("UninstallString", "\"" + uninstallExe + "\"");
                    key.SetValue("QuietUninstallString", "\"" + uninstallExe + "\" --silent");
                    key.SetValue("EstimatedSize", estimatedSizeKb, RegistryValueKind.DWord);
                    key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                    key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                }
            }
            catch { }
        }
    }

    class WizardForm : Form
    {
        private int step = 0;
        private Panel pSetup, pProgress, pDone;
        private Panel barTrack, barFill;
        private CheckBox chkDesktop, chkStartMenu, chkLaunch;
        private TextBox txtDir;
#if FULL_LOCAL_AI
        private ComboBox cboModel;
#endif
        private Label lblStatus, lblPercent, lblDonePath;
        private Button btnPrimary, btnCancel;

        private static readonly Color BgWindow = Color.FromArgb(14, 15, 18);
        private static readonly Color BgSurface = Color.FromArgb(22, 23, 27);
        private static readonly Color BgInput = Color.FromArgb(17, 18, 21);
        private static readonly Color BorderSubtle = Color.FromArgb(40, 44, 54);
        private static readonly Color AccentBlue = Color.FromArgb(74, 158, 255);
        private static readonly Color AccentBlueHover = Color.FromArgb(98, 174, 255);
        private static readonly Color AccentMint = Color.FromArgb(48, 209, 88);
        private static readonly Color TextPrimary = Color.FromArgb(244, 245, 248);
        private static readonly Color TextMuted = Color.FromArgb(146, 152, 168);

        public WizardForm()
        {
            Text = "Cài đặt KAGURA VJ Native v3.4.1";
            ClientSize = new Size(510, InstallerCore.IsFullLocalAiEdition ? 336 : 292);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = BgWindow;
            ForeColor = TextPrimary;
            Font = new Font("Segoe UI", 9.5f);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            var header = new Panel { Dock = DockStyle.Top, Height = 64, BackColor = BgSurface };
            header.Controls.Add(new Label
            {
                Text = "KAGURA VJ Native v3.4.1",
                Font = new Font("Segoe UI", 13.5f, FontStyle.Bold),
                ForeColor = Color.White,
                AutoSize = true,
                Location = new Point(22, 12)
            });
            header.Controls.Add(new Label
            {
                Text = InstallerCore.EditionShort,
                Font = new Font("Segoe UI", 8.8f),
                ForeColor = AccentBlue,
                AutoSize = true,
                Location = new Point(23, 38)
            });
            header.Controls.Add(new Panel { Dock = DockStyle.Bottom, Height = 1, BackColor = BorderSubtle });
            Controls.Add(header);

            var footer = new Panel { Dock = DockStyle.Bottom, Height = 56, BackColor = BgSurface };
            footer.Controls.Add(new Panel { Dock = DockStyle.Top, Height = 1, BackColor = BorderSubtle });
            footer.Controls.Add(new Label
            {
                Text = "© 2026 Trần Bình · 1438 Shaders · 103 Trans · 109 Post-FX · 306 Text FX",
                Font = new Font("Segoe UI", 8.0f),
                ForeColor = TextMuted,
                AutoSize = true,
                Location = new Point(18, 21)
            });

            btnCancel = MakeSecondaryBtn("Hủy", 306, 13, 86);
            btnPrimary = MakePrimaryBtn("Cài đặt", 400, 13, 88);
            btnCancel.Click += (s, e) => Close();
            btnPrimary.Click += OnPrimaryClick;
            footer.Controls.AddRange(new Control[] { btnCancel, btnPrimary });
            Controls.Add(footer);

            BuildSetupPage();
            BuildProgressPage();
            BuildDonePage();

            AcceptButton = btnPrimary;
            CancelButton = btnCancel;
            ShowStep(0);
        }

        private Button MakePrimaryBtn(string text, int x, int y, int width)
        {
            var b = new Button
            {
                Text = text,
                Location = new Point(x, y),
                Size = new Size(width, 32),
                FlatStyle = FlatStyle.Flat,
                BackColor = AccentBlue,
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 9.2f, FontStyle.Bold),
                Cursor = Cursors.Hand
            };
            b.FlatAppearance.BorderSize = 0;
            b.FlatAppearance.MouseOverBackColor = AccentBlueHover;
            return b;
        }

        private Button MakeSecondaryBtn(string text, int x, int y, int width)
        {
            var b = new Button
            {
                Text = text,
                Location = new Point(x, y),
                Size = new Size(width, 32),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(30, 33, 40),
                ForeColor = TextPrimary,
                Font = new Font("Segoe UI", 9.0f),
                Cursor = Cursors.Hand
            };
            b.FlatAppearance.BorderSize = 1;
            b.FlatAppearance.BorderColor = BorderSubtle;
            b.FlatAppearance.MouseOverBackColor = Color.FromArgb(44, 48, 58);
            return b;
        }

        private void BuildSetupPage()
        {
            pSetup = new Panel { Dock = DockStyle.Fill, Visible = true };

            var lblDir = new Label
            {
                Text = "Thư mục cài đặt",
                Font = new Font("Segoe UI", 9.0f, FontStyle.Bold),
                ForeColor = TextPrimary,
                Location = new Point(22, 82),
                AutoSize = true
            };

            var dirFrame = new Panel
            {
                Location = new Point(22, 105),
                Size = new Size(380, 30),
                BackColor = BgInput,
                Padding = new Padding(8, 5, 8, 4)
            };
            dirFrame.Paint += (s, e) =>
            {
                using (var pen = new Pen(BorderSubtle))
                    e.Graphics.DrawRectangle(pen, 0, 0, dirFrame.Width - 1, dirFrame.Height - 1);
            };
            txtDir = new TextBox
            {
                Dock = DockStyle.Fill,
                BorderStyle = BorderStyle.None,
                BackColor = BgInput,
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 9.2f),
                Text = InstallerCore.DefaultInstallDir
            };
            dirFrame.Controls.Add(txtDir);

            var btnBrowse = MakeSecondaryBtn("Chọn...", 408, 104, 80);
            btnBrowse.Click += (s, e) =>
            {
                string initialPath = txtDir.Text.Trim();
                if (!Directory.Exists(initialPath))
                {
                    try { initialPath = Path.GetDirectoryName(initialPath); } catch { initialPath = ""; }
                }
                using (var dlg = new FolderBrowserDialog
                {
                    Description = "Chọn thư mục cài đặt (tự động tạo thư mục con KAGURA-VJ-Native)",
                    ShowNewFolderButton = true,
                    SelectedPath = (!string.IsNullOrEmpty(initialPath) && Directory.Exists(initialPath)) ? initialPath : ""
                })
                {
                    if (dlg.ShowDialog() == DialogResult.OK && !string.IsNullOrWhiteSpace(dlg.SelectedPath))
                    {
                        txtDir.Text = InstallerCore.NormalizeInstallDir(dlg.SelectedPath);
                    }
                }
            };

            var lblHint = new Label
            {
                Text = "100% Native GPU (DX12/Vulkan) · Tích hợp sẵn FFmpeg xuất video 1080p/2K/4K 60 FPS.",
                Location = new Point(22, 140),
                Size = new Size(466, 18),
                Font = new Font("Segoe UI", 8.2f),
                ForeColor = TextMuted
            };

            chkDesktop = new CheckBox
            {
                Text = "Lối tắt Desktop",
                Location = new Point(22, 170),
                Size = new Size(155, 24),
                Checked = true,
                ForeColor = TextPrimary
            };
            chkStartMenu = new CheckBox
            {
                Text = "Lối tắt Start Menu",
                Location = new Point(190, 170),
                Size = new Size(180, 24),
                Checked = true,
                ForeColor = TextPrimary
            };

            pSetup.Controls.AddRange(new Control[] { lblDir, dirFrame, btnBrowse, lblHint, chkDesktop, chkStartMenu });

#if FULL_LOCAL_AI
            var lblAi = new Label
            {
                Text = "Model Local AI (Ollama)",
                Font = new Font("Segoe UI", 9.0f, FontStyle.Bold),
                ForeColor = AccentMint,
                Location = new Point(22, 206),
                AutoSize = true
            };
            cboModel = new ComboBox
            {
                Location = new Point(22, 229),
                Size = new Size(466, 28),
                DropDownStyle = ComboBoxStyle.DropDownList,
                BackColor = BgSurface,
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat
            };
            cboModel.Items.Add("qwen2.5:3b (~1.9 GB · Khuyên dùng)");
            cboModel.Items.Add("llama3.2:latest (~2.0 GB)");
            cboModel.Items.Add("Bỏ qua Ollama (dùng Neural AI nhúng sẵn offline)");
            cboModel.SelectedIndex = 0;
            pSetup.Controls.AddRange(new Control[] { lblAi, cboModel });
#endif
            Controls.Add(pSetup);
        }

        private void BuildProgressPage()
        {
            pProgress = new Panel { Dock = DockStyle.Fill, Visible = false };
            lblStatus = new Label
            {
                Text = "Đang chuẩn bị cài đặt...",
                Location = new Point(22, 108),
                Size = new Size(400, 22),
                ForeColor = TextPrimary
            };
            lblPercent = new Label
            {
                Text = "0%",
                Location = new Point(428, 108),
                Size = new Size(60, 22),
                TextAlign = ContentAlignment.TopRight,
                Font = new Font("Segoe UI", 9.2f, FontStyle.Bold),
                ForeColor = AccentBlue
            };
            barTrack = new Panel
            {
                Location = new Point(22, 138),
                Size = new Size(466, 8),
                BackColor = Color.FromArgb(30, 34, 44)
            };
            barFill = new Panel
            {
                Location = new Point(0, 0),
                Size = new Size(0, 8),
                BackColor = AccentBlue
            };
            barTrack.Controls.Add(barFill);
            pProgress.Controls.AddRange(new Control[] { lblStatus, lblPercent, barTrack });
            Controls.Add(pProgress);
        }

        private void BuildDonePage()
        {
            pDone = new Panel { Dock = DockStyle.Fill, Visible = false };
            pDone.Controls.Add(new Label
            {
                Text = "✓  Cài đặt hoàn tất",
                Font = new Font("Segoe UI", 13.5f, FontStyle.Bold),
                ForeColor = AccentMint,
                Location = new Point(22, 92),
                AutoSize = true
            });
            lblDonePath = new Label
            {
                Text = "",
                Location = new Point(24, 128),
                Size = new Size(462, 34),
                Font = new Font("Segoe UI", 8.5f),
                ForeColor = TextMuted
            };
            chkLaunch = new CheckBox
            {
                Text = "Mở KAGURA VJ Native ngay",
                Location = new Point(24, 174),
                Size = new Size(260, 24),
                Checked = true,
                ForeColor = TextPrimary
            };
            pDone.Controls.AddRange(new Control[] { lblDonePath, chkLaunch });
            Controls.Add(pDone);
        }

        private void SetProgress(int pct, string msg)
        {
            int p = Math.Max(0, Math.Min(100, pct));
            barFill.Width = (int)Math.Round(barTrack.Width * (p / 100.0));
            lblPercent.Text = p + "%";
            lblStatus.Text = msg;
        }

        private void ShowStep(int s)
        {
            step = s;
            pSetup.Visible = (s == 0);
            pProgress.Visible = (s == 1);
            pDone.Visible = (s == 2);
            btnCancel.Visible = (s < 2);
            btnCancel.Enabled = (s == 0);
            btnPrimary.Enabled = (s != 1);
            btnPrimary.Text = (s == 0) ? "Cài đặt" : (s == 2) ? "Hoàn tất" : "Đang cài...";
        }

        private void OnPrimaryClick(object sender, EventArgs e)
        {
            if (step == 0) { StartInstall(); return; }
            if (step == 2)
            {
                if (chkLaunch.Checked)
                {
                    string exe = Path.Combine(txtDir.Text.Trim(), "kagura-vj-native.exe");
                    if (File.Exists(exe))
                        Process.Start(new ProcessStartInfo(exe) { WorkingDirectory = txtDir.Text.Trim() });
                }
                Close();
            }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (step == 1)
            {
                e.Cancel = true;
                return;
            }
            base.OnFormClosing(e);
        }

        private void StartInstall()
        {
            string dir;
            try
            {
                dir = InstallerCore.NormalizeInstallDir(txtDir.Text);
                txtDir.Text = dir;
            }
            catch (Exception ex)
            {
                MessageBox.Show("Đường dẫn không hợp lệ: " + ex.Message, "KAGURA VJ Native", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            ShowStep(1);
            SetProgress(0, "Đang chuẩn bị cài đặt...");
            bool desk = chkDesktop.Checked;
            bool sm = chkStartMenu.Checked;
            bool wantAi = false;
            string model = "qwen2.5:3b";
#if FULL_LOCAL_AI
            if (cboModel != null)
            {
                if (cboModel.SelectedIndex == 0) { wantAi = true; model = "qwen2.5:3b"; }
                else if (cboModel.SelectedIndex == 1) { wantAi = true; model = "llama3.2:latest"; }
            }
#endif

            new Thread(() =>
            {
                try
                {
                    InstallerCore.RunInstall(dir, desk, sm, wantAi, model, (pct, msg) =>
                    {
                        BeginInvoke((Action)(() => SetProgress(pct, msg)));
                    });
                    BeginInvoke((Action)(() =>
                    {
                        lblDonePath.Text = "Đã cài vào: " + dir;
                        ShowStep(2);
                    }));
                }
                catch (Exception ex)
                {
                    BeginInvoke((Action)(() =>
                    {
                        MessageBox.Show("Lỗi cài đặt: " + ex.Message, "KAGURA VJ Native", MessageBoxButtons.OK, MessageBoxIcon.Error);
                        ShowStep(0);
                    }));
                }
            }) { IsBackground = true }.Start();
        }
    }
}
