using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("KAGURA VJ v2.5.2 Uninstaller")]
[assembly: AssemblyDescription("Trình gỡ cài đặt KAGURA VJ v2.5.2 — Được tạo bởi Trần Bình")]
[assembly: AssemblyCompany("Trần Bình")]
[assembly: AssemblyProduct("KAGURA VJ v2.5.2")]
[assembly: AssemblyCopyright("© 2026 Trần Bình. All rights reserved.")]
[assembly: AssemblyVersion("2.5.2.0")]
[assembly: AssemblyFileVersion("2.5.2.0")]

namespace KaguraUninstaller
{
    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            bool silent = false;
            bool keepSettings = true;
            foreach (var a in args)
            {
                if (a.Equals("--silent", StringComparison.OrdinalIgnoreCase) || a.Equals("/S", StringComparison.OrdinalIgnoreCase))
                    silent = true;
                else if (a.Equals("--remove-settings", StringComparison.OrdinalIgnoreCase))
                    keepSettings = false;
            }

            if (silent)
            {
                try
                {
                    string dir = UninstallCore.ResolveInstallDir();
                    UninstallCore.Run(dir, keepSettings, (pct, msg) => { });
                    UninstallCore.ScheduleSelfCleanup(Application.ExecutablePath, dir);
                    return 0;
                }
                catch
                {
                    return 1;
                }
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new UninstallForm());
            return 0;
        }
    }

    static class UninstallCore
    {
        private static readonly string[] KnownAppFiles = new[]
        {
            "kagura-vj.exe",
            "WebView2Loader.dll",
            "kagura-settings.default.json",
            "kagura-install-manifest.txt",
            "kagura-smoke-settings.json"
        };

        private static readonly string[] KnownAppSubDirs = new[]
        {
            "EBWebView",
            "kagura-vj.exe.WebView2"
        };

        public static string ResolveInstallDir()
        {
            try
            {
                string exeDir = Path.GetDirectoryName(Application.ExecutablePath);
                if (!string.IsNullOrEmpty(exeDir) && Directory.Exists(exeDir))
                {
                    if (File.Exists(Path.Combine(exeDir, "kagura-vj.exe")) ||
                        File.Exists(Path.Combine(exeDir, "kagura-install-manifest.txt")) ||
                        File.Exists(Path.Combine(exeDir, "WebView2Loader.dll")))
                    {
                        return exeDir;
                    }
                }
            }
            catch { }

            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\KaguraVJ"))
                {
                    if (key != null)
                    {
                        string regLoc = key.GetValue("InstallLocation") as string;
                        if (!string.IsNullOrWhiteSpace(regLoc) && Directory.Exists(regLoc))
                            return regLoc.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                    }
                }
            }
            catch { }

            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "KAGURA-VJ");
        }

        private static bool IsProtectedSystemPath(string dir)
        {
            if (string.IsNullOrWhiteSpace(dir)) return true;
            try
            {
                string full = Path.GetFullPath(dir).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                string root = (Path.GetPathRoot(full) ?? "").TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                if (string.Equals(full, root, StringComparison.OrdinalIgnoreCase)) return true;

                Environment.SpecialFolder[] protectedFolders = new[]
                {
                    Environment.SpecialFolder.Windows,
                    Environment.SpecialFolder.System,
                    Environment.SpecialFolder.ProgramFiles,
                    Environment.SpecialFolder.ProgramFilesX86,
                    Environment.SpecialFolder.UserProfile,
                    Environment.SpecialFolder.DesktopDirectory,
                    Environment.SpecialFolder.MyDocuments,
                    Environment.SpecialFolder.ApplicationData,
                    Environment.SpecialFolder.LocalApplicationData
                };
                foreach (var sf in protectedFolders)
                {
                    string p = Environment.GetFolderPath(sf);
                    if (!string.IsNullOrEmpty(p) &&
                        string.Equals(full, Path.GetFullPath(p).TrimEnd(Path.DirectorySeparatorChar), StringComparison.OrdinalIgnoreCase))
                    {
                        return true;
                    }
                }
            }
            catch { return true; }
            return false;
        }

        public static void Run(string installDir, bool keepSettings, Action<int, string> report)
        {
            report(10, "Đang đóng tiến trình KAGURA VJ đang chạy...");
            foreach (var p in Process.GetProcessesByName("kagura-vj"))
            {
                try { p.Kill(); p.WaitForExit(3000); } catch { }
            }
            Thread.Sleep(400);

            report(30, "Đang xóa biểu tượng Desktop & Start Menu...");
            try
            {
                string desk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "KAGURA VJ.lnk");
                if (File.Exists(desk)) File.Delete(desk);
            }
            catch { }
            try
            {
                string sm = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "KAGURA VJ");
                if (Directory.Exists(sm)) Directory.Delete(sm, true);
            }
            catch { }

            report(50, "Đang gỡ đăng ký khỏi Windows Installed Apps...");
            try { Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\KaguraVJ", false); } catch { }

            report(72, "Đang xóa tệp chương trình KAGURA VJ...");
            string selfExe = Path.GetFullPath(Application.ExecutablePath);
            if (Directory.Exists(installDir))
            {
                var filesToDelete = new System.Collections.Generic.HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (var f in KnownAppFiles) filesToDelete.Add(f);

                // Include any extra files recorded during install
                string manifestPath = Path.Combine(installDir, "kagura-install-manifest.txt");
                if (File.Exists(manifestPath))
                {
                    try
                    {
                        foreach (var line in File.ReadAllLines(manifestPath))
                        {
                            string rel = line.Trim();
                            if (!string.IsNullOrEmpty(rel) && !rel.Contains(".."))
                                filesToDelete.Add(rel);
                        }
                    }
                    catch { }
                }

                if (!keepSettings)
                {
                    filesToDelete.Add("kagura-settings.json");
                }

                foreach (var rel in filesToDelete)
                {
                    try
                    {
                        string target = Path.GetFullPath(Path.Combine(installDir, rel));
                        if (target.Equals(selfExe, StringComparison.OrdinalIgnoreCase)) continue;
                        if (File.Exists(target)) File.Delete(target);
                    }
                    catch { }
                }

                // Remove only known WebView2 runtime cache subdirectories (never arbitrary user folders!)
                foreach (var sub in KnownAppSubDirs)
                {
                    try
                    {
                        string subPath = Path.Combine(installDir, sub);
                        if (Directory.Exists(subPath)) Directory.Delete(subPath, true);
                    }
                    catch { }
                }
            }

            report(100, keepSettings
                ? "Đã gỡ cài đặt KAGURA VJ (giữ lại kagura-settings.json). Bấm Đóng để hoàn tất."
                : "Đã gỡ bỏ hoàn toàn KAGURA VJ. Bấm Đóng để hoàn tất dọn dẹp.");
        }

        public static void ScheduleSelfCleanup(string selfExe, string installDir)
        {
            try
            {
                string safeSelf = Path.GetFullPath(selfExe);
                string safeDir = Path.GetFullPath(installDir);
                bool canRemoveDir = !IsProtectedSystemPath(safeDir);

                // Wait for uninstaller process to exit, delete self with retry (0s overhead once deleted), then remove installDir ONLY if empty (never rmdir /s!)
                string cmd = "/C for /L %i in (1,1,15) do ("
                    + "if exist \"" + safeSelf + "\" ("
                    + "del /f /q \"" + safeSelf + "\" >nul 2>&1 & "
                    + "ping 127.0.0.1 -n 2 >nul))";
                if (canRemoveDir)
                {
                    cmd += " & rmdir \"" + safeDir + "\" >nul 2>&1";
                }

                Process.Start(new ProcessStartInfo("cmd.exe", cmd)
                {
                    WorkingDirectory = Path.GetTempPath(), // Critical: never lock installDir as CWD!
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                });
            }
            catch { }
        }
    }

    class UninstallForm : Form
    {
        private readonly string installDir;
        private CheckBox chkKeepSettings;
        private Panel barTrack, barFill;
        private Label lblStatus;
        private Button btnUninstall, btnClose;
        private bool finished = false;
        private bool running = false;

        private static readonly Color BgWindow = Color.FromArgb(16, 18, 24);
        private static readonly Color BgSurface = Color.FromArgb(23, 26, 35);
        private static readonly Color BorderSubtle = Color.FromArgb(40, 46, 62);
        private static readonly Color AccentDanger = Color.FromArgb(210, 62, 68);
        private static readonly Color AccentDangerHover = Color.FromArgb(230, 78, 84);
        private static readonly Color AccentMint = Color.FromArgb(92, 224, 165);
        private static readonly Color TextPrimary = Color.FromArgb(242, 245, 252);
        private static readonly Color TextMuted = Color.FromArgb(148, 158, 180);

        public UninstallForm()
        {
            installDir = UninstallCore.ResolveInstallDir();
            Text = "Gỡ cài đặt KAGURA VJ";
            ClientSize = new Size(460, 248);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = BgWindow;
            ForeColor = TextPrimary;
            Font = new Font("Segoe UI", 9.5f);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            var header = new Panel { Dock = DockStyle.Top, Height = 58, BackColor = BgSurface };
            header.Controls.Add(new Label
            {
                Text = "Gỡ cài đặt KAGURA VJ",
                Font = new Font("Segoe UI", 12.5f, FontStyle.Bold),
                ForeColor = Color.White,
                AutoSize = true,
                Location = new Point(20, 10)
            });
            header.Controls.Add(new Label
            {
                Text = "v2.5.2",
                Font = new Font("Segoe UI", 8.5f),
                ForeColor = AccentDanger,
                AutoSize = true,
                Location = new Point(21, 34)
            });
            header.Controls.Add(new Panel { Dock = DockStyle.Bottom, Height = 1, BackColor = BorderSubtle });
            Controls.Add(header);

            Controls.Add(new Label
            {
                Text = installDir,
                Location = new Point(20, 74),
                Size = new Size(420, 22),
                Font = new Font("Segoe UI", 8.6f),
                ForeColor = TextMuted
            });

            chkKeepSettings = new CheckBox
            {
                Text = "Giữ lại cài đặt cá nhân (kagura-settings.json)",
                Location = new Point(20, 102),
                Size = new Size(420, 24),
                Checked = true,
                ForeColor = TextPrimary
            };
            Controls.Add(chkKeepSettings);

            lblStatus = new Label
            {
                Text = "Sẵn sàng gỡ cài đặt.",
                Location = new Point(20, 136),
                Size = new Size(420, 20),
                Font = new Font("Segoe UI", 8.8f),
                ForeColor = AccentMint
            };
            Controls.Add(lblStatus);

            barTrack = new Panel
            {
                Location = new Point(20, 162),
                Size = new Size(420, 8),
                BackColor = Color.FromArgb(30, 35, 48)
            };
            barFill = new Panel
            {
                Location = new Point(0, 0),
                Size = new Size(0, 8),
                BackColor = AccentDanger
            };
            barTrack.Controls.Add(barFill);
            Controls.Add(barTrack);

            var footer = new Panel { Dock = DockStyle.Bottom, Height = 54, BackColor = BgSurface };
            footer.Controls.Add(new Panel { Dock = DockStyle.Top, Height = 1, BackColor = BorderSubtle });
            footer.Controls.Add(new Label
            {
                Text = "© 2026 Trần Bình",
                Font = new Font("Segoe UI", 8.2f),
                ForeColor = TextMuted,
                AutoSize = true,
                Location = new Point(20, 20)
            });

            btnClose = new Button
            {
                Text = "Hủy",
                Location = new Point(256, 12),
                Size = new Size(84, 32),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(34, 39, 52),
                ForeColor = TextPrimary,
                Cursor = Cursors.Hand
            };
            btnClose.FlatAppearance.BorderSize = 1;
            btnClose.FlatAppearance.BorderColor = BorderSubtle;

            btnUninstall = new Button
            {
                Text = "Gỡ cài đặt",
                Location = new Point(348, 12),
                Size = new Size(92, 32),
                FlatStyle = FlatStyle.Flat,
                BackColor = AccentDanger,
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 9.0f, FontStyle.Bold),
                Cursor = Cursors.Hand
            };
            btnUninstall.FlatAppearance.BorderSize = 0;
            btnUninstall.FlatAppearance.MouseOverBackColor = AccentDangerHover;

            btnUninstall.Click += OnUninstallClick;
            btnClose.Click += (s, e) => Close();
            footer.Controls.AddRange(new Control[] { btnClose, btnUninstall });
            Controls.Add(footer);
        }

        private void SetProgress(int pct, string msg)
        {
            int p = Math.Max(0, Math.Min(100, pct));
            barFill.Width = (int)Math.Round(barTrack.Width * (p / 100.0));
            if (p >= 100) barFill.BackColor = AccentMint;
            lblStatus.Text = msg;
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (running)
            {
                e.Cancel = true;
                return;
            }
            base.OnFormClosing(e);
        }

        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            if (finished)
            {
                UninstallCore.ScheduleSelfCleanup(Application.ExecutablePath, installDir);
            }
            base.OnFormClosed(e);
        }

        private void OnUninstallClick(object sender, EventArgs e)
        {
            if (finished) { Close(); return; }
            running = true;
            btnUninstall.Enabled = false;
            btnClose.Enabled = false;
            chkKeepSettings.Enabled = false;
            bool keep = chkKeepSettings.Checked;

            new Thread(() =>
            {
                try
                {
                    UninstallCore.Run(installDir, keep, (pct, msg) =>
                    {
                        BeginInvoke((Action)(() => SetProgress(pct, msg)));
                    });
                    BeginInvoke((Action)(() =>
                    {
                        running = false;
                        finished = true;
                        btnClose.Text = "Đóng";
                        btnClose.Location = new Point(348, 12);
                        btnClose.Size = new Size(92, 32);
                        btnClose.Enabled = true;
                        btnUninstall.Visible = false;
                    }));
                }
                catch (Exception ex)
                {
                    BeginInvoke((Action)(() =>
                    {
                        running = false;
                        MessageBox.Show("Lỗi khi gỡ cài đặt: " + ex.Message, "Gỡ cài đặt KAGURA VJ", MessageBoxButtons.OK, MessageBoxIcon.Error);
                        btnClose.Enabled = true;
                    }));
                }
            }) { IsBackground = true }.Start();
        }
    }
}
