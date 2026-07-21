# Home Manager module for OpenScreen
# Usage in flake-based Home Manager config:
#
#   inputs.screenshut.url = "github:siddharthvaddem/openscreen";
#
#   { inputs, ... }: {
#     imports = [ inputs.screenshut.homeManagerModules.default ];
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
    home.packages = [ cfg.package ];
  };
}
