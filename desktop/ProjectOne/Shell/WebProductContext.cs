using System.Text.Json;

namespace SysOne.ProjectOne;

internal static class WebProductContext
{
    public const string Origin = "https://product.sysone.invalid";

    public static string Script(string product, string version, string session)
    {
        var context = JsonSerializer.Serialize(new { product, version, session, runtime = "web/1" });
        return $$"""
            (() => {
                if (window.top !== window || location.origin !== "{{Origin}}") return;
                const context = Object.freeze({{context}});
                Object.defineProperty(window, "SysOneNative", {
                    value: Object.freeze({
                        hello: () => ({ v: 1, methods: ["hello", "context"] }),
                        context: () => context
                    })
                });
            })();
            """;
    }
}
