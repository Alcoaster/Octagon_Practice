'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class UserGroup extends Model {
    static associate(models) {
      // Добавляем ассоциацию с User
      UserGroup.belongsTo(models.User, {
        foreignKey: 'userId',
        as: 'user'
      });
      
      // Добавляем ассоциацию с Group
      UserGroup.belongsTo(models.Group, {
        foreignKey: 'groupId',
        as: 'group'
      });
    }
  }
  UserGroup.init({
    role: { 
      type: DataTypes.ENUM('member', 'curator', 'admin'),
      defaultValue: 'member'
    }
  }, {
    sequelize,
    modelName: 'UserGroup',
    tableName: 'UserGroups'
  });
  return UserGroup;
};