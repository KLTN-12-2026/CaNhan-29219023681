using System.Text.Json.Serialization;
namespace NovaPc.Api.Services;

public sealed record GhnParcelItem(string Name, string Code, int Quantity, long Price, int Weight, int Length, int Width, int Height);
public sealed class GhnShipment
{
    public string Province { get; set; } = "";
    public string Ward { get; set; } = "";
    public int WardId { get; set; }
    public bool BookingStarted { get; set; }
    public long Insurance { get; set; }
    public List<GhnParcelItem> Items { get; set; } = [];
    [JsonIgnore] public int Weight => Items.Sum(i => i.Weight * i.Quantity);
    [JsonIgnore] public int Length => Items.Max(i => i.Length);
    [JsonIgnore] public int Width => Items.Max(i => i.Width);
    [JsonIgnore] public int Height => Items.Sum(i => i.Height * i.Quantity);
    [JsonIgnore] public int Service => Weight < 20000 ? 2 : 5;
    public string FullAddress(string street) => $"{street}, {Ward}, {Province}";
}
