using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

public static class SpecJson
{
    public static string Of(object value) => JsonSerializer.Serialize(value, new JsonSerializerOptions(JsonSerializerDefaults.Web));
}
