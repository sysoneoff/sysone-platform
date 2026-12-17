using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using SysOne.ProjectOne;

// Real ProductSdk listeners, no production credentials or external services.
internal static class SdkWireFixture
{
    private static void Check(bool condition, string scenario)
    {
        if (!condition) throw new InvalidOperationException("SDK wire fixture: " + scenario);
    }

    private static TcpClient Connect(ProductSdk sdk)
    {
        var client = new TcpClient(AddressFamily.InterNetwork);
        try
        {
            client.ReceiveTimeout = 6000;
            client.SendTimeout = 6000;
            client.NoDelay = true;
            client.Connect(IPAddress.Loopback, sdk.Port);
            return client;
        }
        catch { client.Dispose(); throw; }
    }

    private static SdkReply Call(ProductSdk sdk, string nonce, string method,
        string capability = null, string slot = null, string saveRequest = null, int protocol = 1,
        bool split = false, string digest = null, int size = 0)
    {
        var id = Guid.NewGuid().ToString("N");
        var request = new SdkRequest { v = protocol, id = id, nonce = nonce, method = method,
            capability = capability, slot = slot, saveRequest = saveRequest, digest = digest, size = size };
        var frame = PackageFormat.Serialize(request);
        using var client = Connect(sdk);
        using var stream = client.GetStream();
        if (split)
        {
            stream.Write(frame, 0, 7);
            Thread.Sleep(10);
            stream.Write(frame, 7, frame.Length - 7);
        }
        else stream.Write(frame, 0, frame.Length);
        stream.WriteByte(10);
        using var data = new MemoryStream();
        while (true)
        {
            int ch = stream.ReadByte();
            Check(ch >= 0, "complete LF-terminated reply");
            if (ch == 10) break;
            Check(data.Length < 8192, "response bound");
            data.WriteByte((byte)ch);
        }
        var reply = PackageFormat.Parse<SdkReply>(data.ToArray());
        Check(reply.v == 1 && reply.id == (protocol == 1 ? id : null), "reply identity");
        return reply;
    }

    private static bool Closed(SocketError error) =>
        error == SocketError.ConnectionReset || error == SocketError.ConnectionAborted ||
        error == SocketError.Shutdown;

    private static void RejectFrame(ProductSdk sdk, byte[] frame)
    {
        using var client = Connect(sdk);
        using var stream = client.GetStream();
        try
        {
            stream.Write(frame, 0, frame.Length);
            client.Client.Shutdown(SocketShutdown.Send);
            Check(stream.ReadByte() == -1, "invalid frame must not receive a reply");
        }
        catch (IOException error) when (error.InnerException is SocketException socket && Closed(socket.SocketErrorCode)) { }
        catch (SocketException error) when (Closed(error.SocketErrorCode)) { }
        // A read timeout is not an accepted rejection. Verify the listener still works.
        Check(Call(sdk, sdk.Nonce, "ping").ok, "listener recovers after rejected frame");
    }

    internal static void Run()
    {
        long clock = 0;
        int active = 1, readyCount = 0, captures = 0;
        var session = new CooperativeSession("previous", () => Interlocked.Read(ref clock));
        string firstId = Guid.NewGuid().ToString("N"), otherId = Guid.NewGuid().ToString("N");
        using var first = new ProductSdk("sdk-wire", "1.0", "account-a", Path.GetTempPath(),
            () => Volatile.Read(ref active) == 1, ready: () => Interlocked.Increment(ref readyCount),
            session: session, sessionId: firstId, capture: _ => { Interlocked.Increment(ref captures); return true; });
        using var other = new ProductSdk("sdk-wire", "1.0", "account-b", Path.GetTempPath(),
            () => true, sessionId: otherId);

        Check(first.Nonce != other.Nonce && first.Port != other.Port, "unique launch capability");
        var ctx = Call(first, first.Nonce, "context", split: true);
        var otherCtx = Call(other, other.Nonce, "context");
        Check(ctx.ok && otherCtx.ok && ctx.context.session == firstId && otherCtx.context.session == otherId &&
            ctx.context.player != otherCtx.context.player && ctx.context.product == "sdk-wire" &&
            ctx.context.runtime == "windows.exe/1", "account and launch context isolation");
        Check(Call(other, first.Nonce, "context").error == "unauthorized", "cross-launch nonce");
        Check(Call(first, first.Nonce, "ping", protocol: 2).error == "invalid_request", "protocol version");
        Check(Call(first, first.Nonce, "hello").methods.Contains("session.poll"), "cooperative discovery");
        Check(!Call(other, other.Nonce, "hello").methods.Contains("session.poll"), "optional method discovery");
        Check(Call(first, first.Nonce, "hello").methods.Contains("capture.submit") &&
            !Call(other, other.Nonce, "hello").methods.Contains("capture.submit"), "optional capture discovery");
        var shot = Guid.NewGuid().ToString("N");
        string hash = new string('a', 64);
        Check(!Call(first, other.Nonce, "capture.submit", "capture-png/1", shot, digest: hash, size: 128).ok &&
            !Call(first, first.Nonce, "capture.submit", "capture-png/1", "../bad", digest: hash, size: 128).ok &&
            !Call(first, first.Nonce, "capture.submit", "capture-png/1", shot, digest: hash, size: 9*1024*1024).ok &&
            Volatile.Read(ref captures) == 0, "capture request validation");
        Check(Call(first, first.Nonce, "capture.submit", "capture-png/1", shot, digest: hash, size: 128).ok &&
            !Call(first, first.Nonce, "capture.submit", "capture-png/1", shot, digest: hash, size: 128).ok &&
            Volatile.Read(ref captures) == 1, "capture rate limit and callback");

        RejectFrame(first, new byte[] { 10 });
        RejectFrame(first, Encoding.UTF8.GetBytes("{\n"));
        RejectFrame(first, Encoding.UTF8.GetBytes("{\"v\":1}")); // EOF without LF
        RejectFrame(first, Enumerable.Repeat((byte)'x', 4096).ToArray());

        const string cap = CooperativeSession.Capability;
        Check(Call(first, other.Nonce, "session.poll", cap).error == "unauthorized" && !session.Registered,
            "wrong nonce cannot opt in");
        Check(Call(first, first.Nonce, "session.poll", "save-exit/2").error == "unsupported_method" &&
            !session.Registered, "wrong capability cannot opt in");
        Check(Call(first, first.Nonce, "session.poll", cap).session.resumeSlot == "previous" &&
            !session.CanSave, "restore before save");
        Check(!Call(first, first.Nonce, "session.restored", cap, "wrong").ok, "wrong restore slot");
        Check(Call(first, first.Nonce, "session.restored", cap, "previous").ok &&
            Call(first, first.Nonce, "session.restored", cap, "previous").ok, "idempotent restore");
        Check(Call(first, first.Nonce, "session.poll", cap).session.resumeSlot == null, "restore consumed");
        Check(Call(first, other.Nonce, "session.ready").error == "unauthorized" &&
            Volatile.Read(ref readyCount) == 0, "unauthorized ready");
        Check(Call(first, first.Nonce, "session.ready").ok && Volatile.Read(ref readyCount) == 1, "ready signal");

        Check(session.BeginSave(), "begin first checkpoint");
        var stale = Call(first, first.Nonce, "session.poll", cap).session.saveRequest;
        Check(!string.IsNullOrEmpty(stale), "request delivered");
        Interlocked.Exchange(ref clock, CooperativeSession.SaveDeadlineMs - 1);
        Check(Call(first, first.Nonce, "session.poll", cap).session.saveRequest == stale, "before deadline");
        Interlocked.Exchange(ref clock, CooperativeSession.SaveDeadlineMs);
        Check(Call(first, first.Nonce, "session.poll", cap).session.saveRequest == null &&
            !Call(first, first.Nonce, "session.saved", cap, "main", stale).ok &&
            session.FinishSave(true) == null, "expired request cannot commit or be extended by poll");
        Check(session.BeginSave(), "new request after timeout");
        var request = Call(first, first.Nonce, "session.poll", cap).session.saveRequest;
        Check(!string.IsNullOrEmpty(request) && request != stale &&
            !Call(first, first.Nonce, "session.saved", cap, "main", stale).ok, "old generation rejected");
        Check(!Call(first, first.Nonce, "session.saved", cap, "../main", request).ok, "invalid slot");
        Check(Call(first, first.Nonce, "session.saved", cap, "main", request).ok &&
            Call(first, first.Nonce, "session.saved", cap, "main", request).ok, "idempotent save");
        Check(Call(first, first.Nonce, "session.poll", cap).session.saveRequest == null &&
            session.FinishSave(true) == "main", "confirmed clean completion");
        Volatile.Write(ref active, 0);
        Check(Call(first, first.Nonce, "context").error == "session_closed" &&
            Call(first, first.Nonce, "session.poll", cap).error == "session_closed" &&
            Call(other, other.Nonce, "ping").ok, "closed session does not affect another");
    }
}
