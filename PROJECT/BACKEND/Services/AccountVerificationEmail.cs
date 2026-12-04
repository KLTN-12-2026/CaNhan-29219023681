using System.Net;
using System.Net.Mail;
using System.Text;

namespace NovaPc.Api.Services;

public sealed class AccountVerificationEmail(IConfiguration configuration, IHostEnvironment environment)
{
    public bool IsAvailable => SmtpHost is not null && SmtpFrom is not null || environment.IsDevelopment();
    public bool UsesDevelopmentCode => environment.IsDevelopment() && (SmtpHost is null || SmtpFrom is null);

    private string? SmtpHost => ReadSetting("Host");
    private string? SmtpFrom => ReadSetting("From");

    private string? ReadSetting(string key) =>
        string.IsNullOrWhiteSpace(configuration[$"Smtp:{key}"]) ? null : configuration[$"Smtp:{key}"];

    public async Task SendAsync(string recipient, string code, string subject, CancellationToken cancellationToken)
    {
        if (UsesDevelopmentCode) return;

        using var message = new MailMessage
        {
            From = new MailAddress(SmtpFrom!, ReadSetting("DisplayName") ?? "NOVA PC"),
            Subject = subject,
            Body = $"Mã xác thực NOVA PC của bạn là {code}. Mã có hiệu lực trong 10 phút.",
            IsBodyHtml = false,
            SubjectEncoding = Encoding.UTF8,
            BodyEncoding = Encoding.UTF8,
        };
        message.To.Add(recipient);
        using var client = new SmtpClient(SmtpHost!, configuration.GetValue("Smtp:Port", 587))
        {
            EnableSsl = configuration.GetValue("Smtp:EnableSsl", true),
        };
        if (ReadSetting("Username") is { } username)
        {
            client.Credentials = new NetworkCredential(username, configuration["Smtp:Password"]);
        }

        await client.SendMailAsync(message, cancellationToken);
    }
}
