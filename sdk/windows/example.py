from sysone import SysOne, SysOneError

def main():
    try:
        sdk = SysOne()
        context = sdk.context()
        print("SysOne connected:", context["product"], context["version"])
        # Use context["saveDirectory"] for the product's local save files.
        # Never print or transmit SYSONE_SDK_NONCE.
    except SysOneError:
        print("Launch this product through SysOne.")

if __name__ == "__main__":
    main()
