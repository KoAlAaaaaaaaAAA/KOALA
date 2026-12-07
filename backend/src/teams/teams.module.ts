import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { EditionsModule } from '../editions/editions.module.js';
import { TeamsController } from './teams.controller.js';
import { TeamsService } from './teams.service.js';

@Module({
  imports: [AuthModule, EditionsModule],
  controllers: [TeamsController],
  providers: [TeamsService],
})
export class TeamsModule {}
