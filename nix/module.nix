# NixOS module for OpenScreen
# Usage in flake-based NixOS config:
#
#   inputs.screenshut.url = "github:siddharthvaddem/openscreen";
#
#   { inputs, ... }: {
#     imports = [ inputs.screenshut.nixosModules.default ];
#     programs.screenshut.enable = true;
#   }
self:
{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.programs.screenshut;
in
{
  options.programs.screenshut = {
    enable = lib.mkEnableOption "OpenScreen screen recorder";

    package = lib.mkOption {
      type = lib.types.package;
      default = self.packages.${pkgs.stdenv.hostPlatform.system}.screenshut;
      defaultText = lib.literalExpression "inputs.screenshut.packages.\${pkgs.stdenv.hostPlatform.system}.screenshut";
      description = "The OpenScreen package to use.";
    };
  };

  config = lib.mkIf cfg.enable {
    environment.systemPackages = [ cfg.package ];

    # Screen capture on Wayland requires xdg-desktop-portal.
    # We enable the base portal; users should also enable a
    # desktop-specific portal (e.g. xdg-desktop-portal-gtk,
    # xdg-desktop-portal-hyprland) in their DE config.
    xdg.portal.enable = lib.mkDefault true;
  };
}
