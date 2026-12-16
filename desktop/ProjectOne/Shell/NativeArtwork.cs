using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Http;
using System.Runtime.CompilerServices;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media.Imaging;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;

namespace SysOne.ProjectOne;

// Display-only artwork: immutable raw GitHub URLs, no cookies, redirects or authorization.
public sealed class NativeArtwork : DependencyObject
{
    private const int Limit = 4 * 1024 * 1024;
    private const int CacheLimit = 16 * 1024 * 1024;
    private static readonly HttpClient Client = new(new HttpClientHandler
        { AllowAutoRedirect = false, UseCookies = false }) { Timeout = TimeSpan.FromSeconds(10) };
    private static readonly SemaphoreSlim Slots = new(2, 2);
    private static readonly Dictionary<string, byte[]> Cache = new(StringComparer.Ordinal);
    private static readonly Queue<string> Order = new();
    private static int cachedBytes;
    private sealed class Request
    {
        public CancellationTokenSource? Current;
        public Action? Ready;
    }
    private static readonly ConditionalWeakTable<Image, Request> Requests = new();
    public static readonly DependencyProperty UrlProperty = DependencyProperty.RegisterAttached(
        "Url", typeof(string), typeof(NativeArtwork), new PropertyMetadata(null, Changed));
    public static string? GetUrl(DependencyObject element) => (string?)element.GetValue(UrlProperty);
    public static void SetUrl(DependencyObject element, string? value) => element.SetValue(UrlProperty, value);

    internal static void SetReadyHandler(Image image, Action? handler) => EnsureRequest(image).Ready = handler;

    private static Request EnsureRequest(Image image)
    {
        if (!Requests.TryGetValue(image, out var request))
        {
            request = Requests.GetValue(image, _ => new Request());
            image.Loaded += (_, _) => Load(image);
            image.Unloaded += (_, _) =>
            {
                request.Current?.Cancel();
                image.Source = null;
            };
        }
        return request;
    }

    private static void Changed(DependencyObject element, DependencyPropertyChangedEventArgs args)
    {
        if (element is not Image image) return;
        var request = EnsureRequest(image);
        request.Current?.Cancel();
        image.Source = null;
        if (image.IsLoaded) Load(image);
    }

    private static async void Load(Image image)
    {
        var request = Requests.GetValue(image, _ => new Request());
        request.Current?.Cancel();
        var url = GetUrl(image);
        if (!Catalog.ValidArtwork(url)) return;
        using var cancel = new CancellationTokenSource();
        request.Current = cancel;
        var token = cancel.Token;
        try
        {
            await Slots.WaitAsync(token);
            try
            {
                var bytes = await GetBytes(url!, token);
                token.ThrowIfCancellationRequested();
                using var stream = new InMemoryRandomAccessStream();
                using (var writer = new DataWriter(stream))
                {
                    writer.WriteBytes(bytes);
                    await writer.StoreAsync();
                    writer.DetachStream();
                }
                stream.Seek(0);
                var decoder = await BitmapDecoder.CreateAsync(stream);
                if (decoder.PixelWidth == 0 || decoder.PixelHeight == 0 ||
                    decoder.PixelWidth > 8192 || decoder.PixelHeight > 8192 ||
                    (ulong)decoder.PixelWidth * decoder.PixelHeight > 20000000) return;
                var maximum = double.IsFinite(image.Width) && image.Width <= 400 ? 320.0 : 1440.0;
                var scale = Math.Min(1, maximum / Math.Max(decoder.PixelWidth, decoder.PixelHeight));
                stream.Seek(0);
                var bitmap = new BitmapImage
                {
                    DecodePixelWidth = Math.Max(1, (int)(decoder.PixelWidth * scale)),
                    DecodePixelHeight = Math.Max(1, (int)(decoder.PixelHeight * scale))
                };
                await bitmap.SetSourceAsync(stream);
                if (!token.IsCancellationRequested && image.IsLoaded && GetUrl(image) == url)
                {
                    image.Source = bitmap;
                    request.Ready?.Invoke();
                }
            }
            finally { Slots.Release(); }
        }
        catch (Exception e) when (e is HttpRequestException or IOException or OperationCanceledException or
            ArgumentException or InvalidOperationException or System.Runtime.InteropServices.COMException)
        {
            // Keep the built-in placeholder; a media error must not interrupt navigation.
        }
        finally { if (ReferenceEquals(request.Current, cancel)) request.Current = null; }
    }

    private static async Task<byte[]> GetBytes(string url, CancellationToken token)
    {
        lock (Cache) { if (Cache.TryGetValue(url, out var existing)) return existing; }
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
        deadline.CancelAfter(TimeSpan.FromSeconds(10));
        using var response = await Client.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, deadline.Token).ConfigureAwait(false);
        response.EnsureSuccessStatusCode();
        if (response.Content.Headers.ContentLength > Limit) throw new IOException("Artwork too large.");
        using var input = await response.Content.ReadAsStreamAsync(deadline.Token).ConfigureAwait(false);
        using var output = new MemoryStream();
        var buffer = new byte[32768];
        int count;
        while ((count = await input.ReadAsync(buffer.AsMemory(), deadline.Token).ConfigureAwait(false)) > 0)
        {
            if (output.Length + count > Limit) throw new IOException("Artwork too large.");
            output.Write(buffer, 0, count);
        }
        var bytes = output.ToArray();
        if (bytes.Length == 0) throw new IOException("Empty artwork.");
        lock (Cache)
        {
            if (Cache.TryGetValue(url, out var existing)) return existing;
            while (cachedBytes + bytes.Length > CacheLimit || Order.Count >= 12)
            {
                var oldest = Order.Dequeue();
                cachedBytes -= Cache[oldest].Length;
                Cache.Remove(oldest);
            }
            Cache[url] = bytes;
            Order.Enqueue(url);
            cachedBytes += bytes.Length;
        }
        return bytes;
    }
}
